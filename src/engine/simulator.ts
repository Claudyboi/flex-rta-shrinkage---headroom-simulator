import type {
  AgentEvaluation,
  HealthIssue,
  HourlyIntervalResult,
  InlineAdjustments,
  LOB,
  LobIntervalMetrics,
  ParsedDataset,
  ParticipantMatchItem,
  ParticipantPasteResult,
  RelevantDetailRecord,
  SimulationSummary,
  SurpriseBlock,
  TimeRange,
} from '../types/rta';
import {
  INTERVAL_HOURS,
  formatHourIntervalLabel,
  formatMinutes,
  normalizeNameKey,
  parseBreakOrLunchWindow,
  parseSingleTimeRange,
  parseTimeRangeList,
} from '../utils/timeAndDate';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function buildDirectoryLookup(details: RelevantDetailRecord[]) {
  const byKey = new Map<string, RelevantDetailRecord>();
  for (const d of details) {
    if (d.zohoName) byKey.set(normalizeNameKey(d.zohoName), d);
    if (d.zdName) byKey.set(normalizeNameKey(d.zdName), d);
    if (d.flexEmail) byKey.set(normalizeNameKey(d.flexEmail), d);
  }
  return byKey;
}

function markRange(mask: Uint8Array, range: TimeRange | null) {
  if (!range) return;
  const start = Math.max(0, Math.min(1440, range.start));
  const end = Math.max(0, Math.min(1440, range.end));
  for (let m = start; m < end; m++) {
    mask[m] = 1;
  }
}

function findContiguousRanges(maskA: Uint8Array, maskB: Uint8Array): TimeRange[] {
  const ranges: TimeRange[] = [];
  let inRun = false;
  let runStart = 0;
  for (let m = 0; m < 1440; m++) {
    const hit = maskA[m] === 1 && maskB[m] === 1;
    if (hit && !inRun) {
      inRun = true;
      runStart = m;
    } else if (!hit && inRun) {
      inRun = false;
      ranges.push({
        start: runStart,
        end: m,
        raw: `${formatMinutes(runStart)}-${formatMinutes(m, m === 1440)}`,
      });
    }
  }
  if (inRun) {
    ranges.push({
      start: runStart,
      end: 1440,
      raw: `${formatMinutes(runStart)}-${formatMinutes(1440, true)}`,
    });
  }
  return ranges;
}

function computeLobMetrics(
  schedFTE: number,
  basePlannedOffFTE: number,
  baseTotalOffFTE: number,
  blockAddedFTE: number,
  inlineAddedFTE: number
): LobIntervalMetrics {
  const addedFTE = Math.max(0, blockAddedFTE + inlineAddedFTE);
  const newPlannedOffFTE = basePlannedOffFTE + addedFTE;
  const newTotalOffFTE = baseTotalOffFTE + addedFTE;
  const onFloorFTE = Math.max(0, schedFTE - newTotalOffFTE);

  const plannedPct = schedFTE > 0 ? round2((newPlannedOffFTE / schedFTE) * 100) : 0;
  const totalPct = schedFTE > 0 ? round2((newTotalOffFTE / schedFTE) * 100) : 0;

  // Strict <50% Headroom Math
  const rawHeadroomFTE = 0.5 * schedFTE - newTotalOffFTE;
  const maxWholeAgents =
    schedFTE <= 0 || rawHeadroomFTE <= 1e-9
      ? 0
      : Math.max(0, Math.ceil(rawHeadroomFTE - 1e-9) - 1);
  const max30mAgents =
    schedFTE <= 0 || rawHeadroomFTE <= 1e-9
      ? 0
      : Math.max(0, Math.ceil((rawHeadroomFTE - 1e-9) / 0.5) - 1);

  const isBreach = schedFTE > 0 && (totalPct >= 50 || plannedPct >= 50);
  const breachOverageFTE = rawHeadroomFTE < 0 ? round2(Math.abs(rawHeadroomFTE)) : 0;

  return {
    schedFTE: round2(schedFTE),
    basePlannedOffFTE: round2(basePlannedOffFTE),
    baseTotalOffFTE: round2(baseTotalOffFTE),
    blockAddedFTE: round2(blockAddedFTE),
    inlineAddedFTE: round2(inlineAddedFTE),
    addedFTE: round2(addedFTE),
    newPlannedOffFTE: round2(newPlannedOffFTE),
    newTotalOffFTE: round2(newTotalOffFTE),
    onFloorFTE: round2(onFloorFTE),
    plannedPct,
    totalPct,
    rawHeadroomFTE: round2(rawHeadroomFTE),
    maxWholeAgents,
    max30mAgents,
    isBreach,
    breachOverageFTE,
  };
}

export function runSimulation(
  dataset: ParsedDataset,
  excludedTeams: string[],
  surpriseBlocks: SurpriseBlock[],
  inlineAdjustments: InlineAdjustments
): SimulationSummary {
  const excludedTeamKeys = new Set(excludedTeams.map(normalizeNameKey));
  const dirLookup = buildDirectoryLookup(dataset.relevantDetails);

  const evaluatedAgents: AgentEvaluation[] = [];
  const healthIssues: HealthIssue[] = [];

  // Filter rows to the active schedule date (if dates exist on rows)
  const dateRows = dataset.masterRows.filter((row) => {
    if (!dataset.scheduleDate || !row.date) return true;
    return row.date === dataset.scheduleDate;
  });

  // Track master rows by normalized name (and aliases) for VLs cross-check
  const masterRowsByName = new Map<string, typeof dateRows>();
  const registerMasterLookup = (name: string, row: (typeof dateRows)[number]) => {
    const key = normalizeNameKey(name);
    if (!key) return;
    const list = masterRowsByName.get(key) || [];
    list.push(row);
    masterRowsByName.set(key, list);
  };

  for (const row of dateRows) {
    registerMasterLookup(row.agentName, row);
    const dirMatch = dirLookup.get(normalizeNameKey(row.agentName));
    if (dirMatch) {
      if (dirMatch.zohoName) registerMasterLookup(dirMatch.zohoName, row);
      if (dirMatch.zdName) registerMasterLookup(dirMatch.zdName, row);
      if (dirMatch.flexEmail) registerMasterLookup(dirMatch.flexEmail, row);
    }

    // Only evaluate rows where Sched/Actual === "Sched" and Status === "Workday"
    if (row.schedActual.trim().toLowerCase() !== 'sched') continue;
    if (row.status.trim().toLowerCase() !== 'workday') continue;

    const dir = dirLookup.get(normalizeNameKey(row.agentName));
    const zohoName = dir?.zohoName || row.agentName;
    const zdName = dir?.zdName || '';
    const flexEmail = dir?.flexEmail || '';

    // Lookup weekly roster (2026SCHEDULE or secondary CSV) via agentName, zohoName, or zdName
    const weeklyEntry =
      dataset.weeklyRosterByAgent[normalizeNameKey(row.agentName)] ||
      dataset.weeklyRosterByAgent[normalizeNameKey(zohoName)] ||
      (zdName ? dataset.weeklyRosterByAgent[normalizeNameKey(zdName)] : undefined);

    const roleClean = row.role.trim();
    const roleLower = roleClean.toLowerCase();
    let lob: LOB | 'Excluded' = 'Excluded';
    if (roleLower === 'agente') lob = 'Email';
    else if (roleLower === 'agentc') lob = 'Chat';

    let exclusionReason: string | null = null;
    if (lob === 'Excluded') {
      exclusionReason = `Role (${roleClean || 'Blank'})`;
    } else if (weeklyEntry?.isRingfence) {
      exclusionReason = `Roster Ringfence (${weeklyEntry.lobWeek})`;
    } else if (row.teamName && excludedTeamKeys.has(normalizeNameKey(row.teamName))) {
      exclusionReason = `Excluded Team (${row.teamName})`;
    }

    const shiftRange = parseSingleTimeRange(row.shift);
    const shiftMask = new Uint8Array(1440);
    const vlAbsentMask = new Uint8Array(1440);
    const activeMask = new Uint8Array(1440);
    const breakMask = new Uint8Array(1440);
    const lunchMask = new Uint8Array(1440);
    const plannedMask = new Uint8Array(1440);
    const totalOfflineMask = new Uint8Array(1440);

    markRange(shiftMask, shiftRange);

    const vlRanges = parseTimeRangeList(row.vl);
    const absentRanges = parseTimeRangeList(row.absent);
    for (const r of vlRanges) markRange(vlAbsentMask, r);
    for (const r of absentRanges) markRange(vlAbsentMask, r);

    let activeMinutesCount = 0;
    for (let m = 0; m < 1440; m++) {
      if (shiftMask[m] === 1 && vlAbsentMask[m] === 0) {
        activeMask[m] = 1;
        activeMinutesCount++;
      }
    }

    const breakWindow = parseBreakOrLunchWindow(row.break1, 15);
    const lunchWindow = parseBreakOrLunchWindow(row.lunch, 60);
    const break2Window = parseBreakOrLunchWindow(row.break2, 15);

    const trainingRanges = parseTimeRangeList(row.training).map((r) => ({
      ...r,
      kind: 'Training' as const,
      desc: row.trainingDescription,
    }));
    const meetingRanges = parseTimeRangeList(row.meeting).map((r) => ({
      ...r,
      kind: 'Meeting' as const,
      desc: row.meetingDescription,
    }));
    const coachingRanges = parseTimeRangeList(row.coaching).map((r) => ({
      ...r,
      kind: 'Coaching' as const,
    }));
    const plannedRanges = [...trainingRanges, ...meetingRanges, ...coachingRanges];

    if (!exclusionReason && activeMinutesCount === 0) {
      exclusionReason =
        vlRanges.length > 0 || absentRanges.length > 0
          ? 'Full-day VL / Absent'
          : 'No Active Shift Window';

      // Flag Health Check if training/meeting/coaching is plotted on full-day VL/Absent
      if (plannedRanges.length > 0 && (vlRanges.length > 0 || absentRanges.length > 0)) {
        healthIssues.push({
          id: `full-vl-${row.rowIndex}`,
          type: 'planned_on_full_vl',
          severity: 'warning',
          agentName: row.agentName,
          teamName: row.teamName,
          role: row.role,
          summary: `Planned offline (${plannedRanges.map((p) => `${p.kind} ${p.raw}`).join(', ')}) plotted on full-day VL/Absent agent`,
          details: `Shift ${row.shift || 'N/A'} · VL: ${row.vl || '—'} · Absent: ${row.absent || '—'}`,
        });
      }
    }

    const included = exclusionReason === null && activeMinutesCount > 0;

    if (activeMinutesCount > 0) {
      const rawBreakMask = new Uint8Array(1440);
      const rawLunchMask = new Uint8Array(1440);
      const rawPlannedMask = new Uint8Array(1440);

      markRange(rawBreakMask, breakWindow);
      markRange(rawLunchMask, lunchWindow);
      markRange(rawBreakMask, lunchWindow);
      markRange(rawBreakMask, break2Window);

      for (const pr of plannedRanges) {
        markRange(rawPlannedMask, pr);
      }

      for (let m = 0; m < 1440; m++) {
        if (activeMask[m] === 1) {
          breakMask[m] = rawBreakMask[m];
          lunchMask[m] = rawLunchMask[m];
          plannedMask[m] = rawPlannedMask[m];
          totalOfflineMask[m] = breakMask[m] === 1 || plannedMask[m] === 1 ? 1 : 0;
        }
      }

      // Check Break/Lunch vs Training/Meeting/Coaching collisions (for non-excluded agents)
      if (included) {
        const collisions = findContiguousRanges(breakMask, plannedMask);
        if (collisions.length > 0) {
          const descParts = [row.trainingDescription, row.meetingDescription].filter(Boolean);
          healthIssues.push({
            id: `collision-${row.rowIndex}`,
            type: 'break_planned_collision',
            severity: 'warning',
            agentName: row.agentName,
            teamName: row.teamName,
            role: row.role,
            summary: `Break/Lunch collides with Training/Meeting/Coaching at ${collisions.map((c) => c.raw).join(', ')}`,
            details: descParts.length > 0 ? descParts.join(' · ') : 'Deduplicated automatically in Total Offline %',
          });
        }
      }
    }

    evaluatedAgents.push({
      id: `${row.rowIndex}-${row.agentName}`,
      agentName: row.agentName,
      zohoName,
      zdName,
      flexEmail,
      teamName: row.teamName,
      role: row.role,
      lob,
      lobWeek: weeklyEntry?.lobWeek || '',
      included,
      exclusionReason,
      shiftRange,
      activeMinutesCount,
      activeMask,
      breakMask,
      lunchMask,
      plannedMask,
      totalOfflineMask,
      vlAbsentMask,
      breakWindow,
      lunchWindow,
      break2Window,
      plannedRanges,
      vlRanges,
      absentRanges,
      secondaryFlags: {
        sme: row.sme,
        voice: row.voice,
        supgate: row.supgate,
        floorwalk: row.floorwalk,
        escalation: row.escalation,
        chat: row.chat,
        specialtask: row.specialtask,
        ot: row.ot,
      },
      rawRow: row,
    });
  }

  // Cross-check VLs tab against MasterSchedule for active scheduleDate
  if (dataset.hasVLsTab && dataset.vlRecords.length > 0) {
    for (const vlRec of dataset.vlRecords) {
      if (dataset.scheduleDate && vlRec.date && vlRec.date !== dataset.scheduleDate) continue;
      if (!vlRec.name) continue;

      const leaveLower = vlRec.leaveType.toLowerCase();
      // Only flag approved leave / suspension / VL / VTO entries
      const matchedRows = masterRowsByName.get(normalizeNameKey(vlRec.name));
      if (!matchedRows || matchedRows.length === 0) {
        healthIssues.push({
          id: `vl-missing-row-${vlRec.rowIndex}`,
          type: 'missing_vl_in_master',
          severity: 'error',
          agentName: vlRec.name,
          teamName: '—',
          role: '—',
          summary: `Approved ${vlRec.leaveType || 'Leave'} in VLs tab not found in MasterSchedule for ${vlRec.date || dataset.scheduleDate}`,
          details: `VTO Hours: ${vlRec.vtoHours || '—'} · Half of Shift: ${vlRec.halfOfShift || '—'}`,
        });
        continue;
      }

      const schedRows = matchedRows.filter((r) => r.schedActual.trim().toLowerCase() === 'sched');
      const targetRow = schedRows[0] || matchedRows[0];
      const hasVlOrAbsent = Boolean(targetRow.vl.trim() || targetRow.absent.trim());
      const isOffStatus = targetRow.status.trim().toLowerCase() !== 'workday';

      if (!hasVlOrAbsent && !isOffStatus) {
        healthIssues.push({
          id: `vl-unplotted-${vlRec.rowIndex}`,
          type: 'missing_vl_in_master',
          severity: 'error',
          agentName: targetRow.agentName || vlRec.name,
          teamName: targetRow.teamName || '—',
          role: targetRow.role || '—',
          summary: `VLs tab lists "${vlRec.leaveType || 'Leave'}" (${vlRec.halfOfShift || vlRec.vtoHours || 'Full/Partial'}) missing from MasterSchedule vl/absent`,
          details: `MasterSchedule Status: ${targetRow.status || 'Blank'} · Shift: ${targetRow.shift || '—'}${leaveLower.includes('susp') ? ' · Suspension' : ''}`,
        });
      }
    }
  }

  // Aggregate hourly buckets for h = 5..23
  const includedAgents = evaluatedAgents.filter((a) => a.included);
  const activeEmailHC = includedAgents.filter((a) => a.lob === 'Email').length;
  const activeChatHC = includedAgents.filter((a) => a.lob === 'Chat').length;
  const excludedCount = evaluatedAgents.filter((a) => !a.included).length;

  const intervals: HourlyIntervalResult[] = [];
  let peakEmailOfflinePct = 0;
  let peakEmailHour = '—';
  let peakChatOfflinePct = 0;
  let peakChatHour = '—';
  let peakCombinedOfflinePct = 0;
  let peakCombinedHour = '—';
  let breachIntervalCount = 0;

  for (const hour of INTERVAL_HOURS) {
    const startMin = hour * 60;
    const endMin = (hour + 1) * 60;

    let emailActiveMins = 0;
    let emailPlannedMins = 0;
    let emailTotalOffMins = 0;

    let chatActiveMins = 0;
    let chatPlannedMins = 0;
    let chatTotalOffMins = 0;

    for (const agent of includedAgents) {
      let aMins = 0;
      let pMins = 0;
      let tMins = 0;
      for (let m = startMin; m < endMin; m++) {
        if (agent.activeMask[m] === 1) {
          aMins++;
          if (agent.plannedMask[m] === 1) pMins++;
          if (agent.totalOfflineMask[m] === 1) tMins++;
        }
      }
      if (agent.lob === 'Email') {
        emailActiveMins += aMins;
        emailPlannedMins += pMins;
        emailTotalOffMins += tMins;
      } else if (agent.lob === 'Chat') {
        chatActiveMins += aMins;
        chatPlannedMins += pMins;
        chatTotalOffMins += tMins;
      }
    }

    let emailBlockAddedFTE = 0;
    let chatBlockAddedFTE = 0;
    for (const block of surpriseBlocks) {
      if (!block.enabled) continue;
      const overlap = Math.max(0, Math.min(endMin, block.endMin) - Math.max(startMin, block.startMin));
      if (overlap > 0) {
        const factor = overlap / 60;
        emailBlockAddedFTE += block.emailAgents * factor;
        chatBlockAddedFTE += block.chatAgents * factor;
      }
    }

    const inline = inlineAdjustments[hour] || { email: 0, chat: 0 };

    const emailMetrics = computeLobMetrics(
      emailActiveMins / 60,
      emailPlannedMins / 60,
      emailTotalOffMins / 60,
      emailBlockAddedFTE,
      inline.email || 0
    );

    const chatMetrics = computeLobMetrics(
      chatActiveMins / 60,
      chatPlannedMins / 60,
      chatTotalOffMins / 60,
      chatBlockAddedFTE,
      inline.chat || 0
    );

    const combinedSchedFTE = round2(emailMetrics.schedFTE + chatMetrics.schedFTE);
    const combinedTotalOffFTE = round2(emailMetrics.newTotalOffFTE + chatMetrics.newTotalOffFTE);
    const combinedTotalPct =
      combinedSchedFTE > 0 ? round2((combinedTotalOffFTE / combinedSchedFTE) * 100) : 0;
    const combinedIsBreach = combinedSchedFTE > 0 && combinedTotalPct >= 50;

    const label = formatHourIntervalLabel(hour);

    if (emailMetrics.schedFTE > 0 && emailMetrics.totalPct >= peakEmailOfflinePct) {
      if (emailMetrics.totalPct > peakEmailOfflinePct || peakEmailHour === '—') {
        peakEmailOfflinePct = emailMetrics.totalPct;
        peakEmailHour = label;
      }
    }
    if (chatMetrics.schedFTE > 0 && chatMetrics.totalPct >= peakChatOfflinePct) {
      if (chatMetrics.totalPct > peakChatOfflinePct || peakChatHour === '—') {
        peakChatOfflinePct = chatMetrics.totalPct;
        peakChatHour = label;
      }
    }
    if (combinedSchedFTE > 0 && combinedTotalPct >= peakCombinedOfflinePct) {
      if (combinedTotalPct > peakCombinedOfflinePct || peakCombinedHour === '—') {
        peakCombinedOfflinePct = combinedTotalPct;
        peakCombinedHour = label;
      }
    }

    if (emailMetrics.isBreach || chatMetrics.isBreach || combinedIsBreach) {
      breachIntervalCount++;
    }

    intervals.push({
      hour,
      label,
      email: emailMetrics,
      chat: chatMetrics,
      combinedSchedFTE,
      combinedTotalOffFTE,
      combinedTotalPct,
      combinedIsBreach,
    });
  }

  return {
    intervals,
    activeEmailHC,
    activeChatHC,
    excludedCount,
    peakEmailOfflinePct,
    peakEmailHour,
    peakChatOfflinePct,
    peakChatHour,
    peakCombinedOfflinePct,
    peakCombinedHour,
    breachIntervalCount,
    evaluatedAgents,
    healthIssues,
  };
}

/**
 * Cleans pasted participant lines (stripping leading bullets/numbering like "1. ", "2) ", "- ", "• ")
 * and matches against Zoho Name, Zendesk Name, or Flex Email.
 * Flags active matched agents who already have a Break/Lunch or Training/Meeting overlap in [startMin, endMin).
 */
export function matchPastedParticipants(
  rawText: string,
  startMin: number,
  endMin: number,
  evaluatedAgents: AgentEvaluation[],
  relevantDetails: RelevantDetailRecord[]
): ParticipantPasteResult {
  // Split by newlines or semicolons; handle comma-separated lists if lines look multi-comma
  const rawLines = rawText
    .split(/[\n;]+/)
    .flatMap((line) => {
      // Only split on commas if line doesn't look like "Last, First" single person
      const commaCount = (line.match(/,/g) || []).length;
      return commaCount >= 2 ? line.split(',') : [line];
    })
    .map((s) => s.trim())
    .filter(Boolean);

  // Build agent lookup map by Zoho, ZD, AgentName, and Flex Email
  const agentLookup = new Map<string, AgentEvaluation[]>();
  const registerAgent = (keyRaw: string, agent: AgentEvaluation) => {
    const k = normalizeNameKey(keyRaw);
    if (!k) return;
    const list = agentLookup.get(k) || [];
    if (!list.includes(agent)) list.push(agent);
    agentLookup.set(k, list);
  };

  for (const ag of evaluatedAgents) {
    registerAgent(ag.agentName, ag);
    registerAgent(ag.zohoName, ag);
    registerAgent(ag.zdName, ag);
    registerAgent(ag.flexEmail, ag);
  }

  const dirLookup = buildDirectoryLookup(relevantDetails);
  const seenKeys = new Set<string>();
  const items: ParticipantMatchItem[] = [];
  let emailCount = 0;
  let chatCount = 0;

  for (const rawToken of rawLines) {
    // Strip leading list numbering and bullets: "1. ", "2) ", "(3) ", "- ", "• ", "* ", "+ "
    const cleanedName = rawToken
      .replace(/^\s*(?:[-•*+◦▪▸]+|(?:\(?\d+[.)]))\s+/, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanedName) continue;
    const key = normalizeNameKey(cleanedName);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    // Resolve via direct agent map, or bridge via relevantdetails
    let matchedAgents = agentLookup.get(key);
    const dirRecord = dirLookup.get(key);
    if ((!matchedAgents || matchedAgents.length === 0) && dirRecord) {
      matchedAgents =
        agentLookup.get(normalizeNameKey(dirRecord.zohoName)) ||
        agentLookup.get(normalizeNameKey(dirRecord.zdName)) ||
        agentLookup.get(normalizeNameKey(dirRecord.flexEmail));
    }

    if (!matchedAgents || matchedAgents.length === 0) {
      if (dirRecord) {
        items.push({
          rawToken,
          cleanedName,
          status: 'excluded',
          matchedAgentName: dirRecord.zohoName || cleanedName,
          zdName: dirRecord.zdName,
          flexEmail: dirRecord.flexEmail,
          lobLabel: dirRecord.lob,
          reason: 'Not on today’s active Sched/Workday roster',
          collisions: [],
        });
      } else {
        items.push({
          rawToken,
          cleanedName,
          status: 'unmatched',
          reason: 'Not found in MasterSchedule or relevantdetails',
          collisions: [],
        });
      }
      continue;
    }

    // Prefer included agent row if multiple exist
    const agent = matchedAgents.find((a) => a.included) || matchedAgents[0];

    if (!agent.included) {
      items.push({
        rawToken,
        cleanedName,
        status: 'excluded',
        matchedAgentName: agent.agentName,
        zdName: agent.zdName,
        flexEmail: agent.flexEmail,
        lobLabel: agent.role,
        reason: agent.exclusionReason || 'Excluded',
        collisions: [],
      });
      continue;
    }

    // Check if agent has active shift minutes overlapping [startMin, endMin)
    let activeOverlapMins = 0;
    for (let m = Math.max(0, startMin); m < Math.min(1440, endMin); m++) {
      if (agent.activeMask[m] === 1) activeOverlapMins++;
    }

    if (activeOverlapMins === 0) {
      items.push({
        rawToken,
        cleanedName,
        status: 'off_shift',
        matchedAgentName: agent.agentName,
        zdName: agent.zdName,
        flexEmail: agent.flexEmail,
        lobLabel: agent.lob,
        reason: `Off-shift during ${formatMinutes(startMin)}–${formatMinutes(endMin, endMin === 1440)} (Shift ${agent.rawRow.shift})`,
        collisions: [],
      });
      continue;
    }

    // Detect existing Break/Lunch or Training/Meeting/Coaching collisions in [startMin, endMin)
    const collisions: string[] = [];
    const overlapsWindow = (r: TimeRange | null) =>
      r !== null && Math.min(endMin, r.end) > Math.max(startMin, r.start);

    if (overlapsWindow(agent.breakWindow) && agent.breakWindow) {
      collisions.push(
        `Break1 ${formatMinutes(agent.breakWindow.start)}–${formatMinutes(agent.breakWindow.end)}`
      );
    }
    if (overlapsWindow(agent.lunchWindow) && agent.lunchWindow) {
      collisions.push(
        `Lunch ${formatMinutes(agent.lunchWindow.start)}–${formatMinutes(agent.lunchWindow.end)}`
      );
    }
    if (overlapsWindow(agent.break2Window) && agent.break2Window) {
      collisions.push(
        `Break2 ${formatMinutes(agent.break2Window.start)}–${formatMinutes(agent.break2Window.end)}`
      );
    }
    for (const pr of agent.plannedRanges) {
      if (overlapsWindow(pr)) {
        const label = `${pr.kind} ${formatMinutes(pr.start)}–${formatMinutes(pr.end, pr.end === 1440)}${pr.desc ? ` (${pr.desc})` : ''}`;
        collisions.push(label);
      }
    }

    if (agent.lob === 'Email') {
      emailCount++;
      items.push({
        rawToken,
        cleanedName,
        status: 'active_email',
        matchedAgentName: agent.agentName,
        zdName: agent.zdName,
        flexEmail: agent.flexEmail,
        lobLabel: 'Email',
        collisions,
      });
    } else {
      chatCount++;
      items.push({
        rawToken,
        cleanedName,
        status: 'active_chat',
        matchedAgentName: agent.agentName,
        zdName: agent.zdName,
        flexEmail: agent.flexEmail,
        lobLabel: 'Chat',
        collisions,
      });
    }
  }

  return {
    emailCount,
    chatCount,
    items,
  };
}
