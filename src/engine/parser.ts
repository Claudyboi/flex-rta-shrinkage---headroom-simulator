import * as XLSX from 'xlsx';
import type {
  MasterScheduleRow,
  ParsedDataset,
  RelevantDetailRecord,
  TeamLeadShift,
  VLRecord,
  WeeklyRosterEntry,
} from '../types/rta';
import {
  normalizeExcelDate,
  normalizeNameKey,
  parseTimePointToMinutes,
  formatMinutes,
} from '../utils/timeAndDate';

function findSheetByName(workbook: XLSX.WorkBook, target: string): XLSX.WorkSheet | null {
  const targetNorm = target.toLowerCase().replace(/\s+/g, '');
  const matchedName = workbook.SheetNames.find(
    (name) => name.toLowerCase().replace(/\s+/g, '') === targetNorm
  );
  return matchedName ? workbook.Sheets[matchedName] : null;
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

/**
 * Formats Break1 / Lunch / Break2 raw Excel values (numbers or strings) cleanly into a string
 * so downstream range/timeline parsing & display both preserve full precision.
 */
function cellToTimeOrRangeString(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    const mins = parseTimePointToMinutes(val, false);
    return mins !== null ? formatMinutes(mins) : '';
  }
  return String(val).trim();
}

function parseMasterScheduleRows(sheet: XLSX.WorkSheet): MasterScheduleRow[] {
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  });
  if (rawMatrix.length < 2) return [];

  // Locate header row (normally row 0, or first row containing AgentName & Shift)
  let headerIdx = 0;
  for (let r = 0; r < Math.min(5, rawMatrix.length); r++) {
    const normCells = rawMatrix[r].map(normalizeHeader);
    if (normCells.includes('agentname') || (normCells.includes('date') && normCells.includes('shift'))) {
      headerIdx = r;
      break;
    }
  }

  const headerRow = rawMatrix[headerIdx].map(normalizeHeader);
  const colIndex = (aliases: string[]): number => {
    for (const a of aliases) {
      const idx = headerRow.indexOf(a);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idxDate = colIndex(['date', 'scheduledate']);
  const idxAgent = colIndex(['agentname', 'name', 'employee']);
  const idxSchedActual = colIndex(['schedactual', 'sched']);
  const idxTeam = colIndex(['teamname', 'team', 'supervisor', 'tl']);
  const idxRole = colIndex(['role', 'lob']);
  const idxStatus = colIndex(['status']);
  const idxSchedule = colIndex(['schedule']);
  const idxShift = colIndex(['shift']);
  const idxBreak1 = colIndex(['break1']);
  const idxLunch = colIndex(['lunch']);
  const idxBreak2 = colIndex(['break2']);
  const idxTraining = colIndex(['training']);
  const idxMeeting = colIndex(['meeting']);
  const idxCoaching = colIndex(['coaching']);
  const idxSme = colIndex(['sme']);
  const idxVoice = colIndex(['voice']);
  const idxVl = colIndex(['vl', 'vacationleave']);
  const idxAbsent = colIndex(['absent', 'absence']);
  const idxOt = colIndex(['ot', 'overtime']);
  const idxTrainDesc = colIndex(['trainingdescription']);
  const idxMeetDesc = colIndex(['meetingdescription']);
  const idxSupgate = colIndex(['supgate']);
  const idxFloorwalk = colIndex(['floorwalk']);
  const idxEscalation = colIndex(['escalation']);
  const idxChat = colIndex(['chat']);
  const idxSpecialTask = colIndex(['specialtask']);
  const idxLastUpdated = colIndex(['lastupdated']);

  if (idxAgent === -1) {
    throw new Error('Could not find an "AgentName" column in MasterSchedule.');
  }

  const getVal = (row: unknown[], idx: number): unknown => (idx >= 0 && idx < row.length ? row[idx] : '');

  const rows: MasterScheduleRow[] = [];
  for (let r = headerIdx + 1; r < rawMatrix.length; r++) {
    const row = rawMatrix[r];
    if (!row || row.every((c) => c === '' || c === null || c === undefined)) continue;

    const agentName = cellToString(getVal(row, idxAgent));
    if (!agentName) continue;

    const rawDateVal = getVal(row, idxDate);
    const normalizedDate = normalizeExcelDate(rawDateVal);

    rows.push({
      rowIndex: r + 1,
      date: normalizedDate,
      rawDate: cellToString(rawDateVal),
      agentName,
      schedActual: cellToString(getVal(row, idxSchedActual)),
      teamName: cellToString(getVal(row, idxTeam)),
      role: cellToString(getVal(row, idxRole)),
      status: cellToString(getVal(row, idxStatus)),
      schedule: cellToString(getVal(row, idxSchedule)),
      shift: cellToString(getVal(row, idxShift)),
      break1: cellToTimeOrRangeString(getVal(row, idxBreak1)),
      lunch: cellToTimeOrRangeString(getVal(row, idxLunch)),
      break2: cellToTimeOrRangeString(getVal(row, idxBreak2)),
      training: cellToString(getVal(row, idxTraining)),
      meeting: cellToString(getVal(row, idxMeeting)),
      coaching: cellToString(getVal(row, idxCoaching)),
      sme: cellToString(getVal(row, idxSme)),
      voice: cellToString(getVal(row, idxVoice)),
      vl: cellToString(getVal(row, idxVl)),
      absent: cellToString(getVal(row, idxAbsent)),
      ot: cellToString(getVal(row, idxOt)),
      trainingDescription: cellToString(getVal(row, idxTrainDesc)),
      meetingDescription: cellToString(getVal(row, idxMeetDesc)),
      supgate: cellToString(getVal(row, idxSupgate)),
      floorwalk: cellToString(getVal(row, idxFloorwalk)),
      escalation: cellToString(getVal(row, idxEscalation)),
      chat: cellToString(getVal(row, idxChat)),
      specialtask: cellToString(getVal(row, idxSpecialTask)),
      lastUpdated: cellToString(getVal(row, idxLastUpdated)),
    });
  }

  return rows;
}

/**
 * Parses 2026SCHEDULE tab:
 * - Row 0 has date headers ONLY above Monday..Sunday columns.
 * - Row 1 has repeating columns: Week TL, Schedule, Time, LOB-Week, Monday..Sunday
 *   where Week TL / Schedule / Time / LOB-Week sit in the 4 columns immediately to the left of Monday (blank in Row 0).
 * - Matches the active MasterSchedule date first, scans left for LOB-Week / Week TL / Schedule / Time,
 *   and reads Team Lead daily shifts directly from the matched date column (marking RD Team Leads as off).
 */
export function parse2026ScheduleForDate(
  sheet: XLSX.WorkSheet,
  targetIsoDate: string
): {
  weeklyRosterByAgent: Record<string, WeeklyRosterEntry>;
  teamLeadShifts: TeamLeadShift[];
} {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  });

  if (matrix.length < 3) {
    return { weeklyRosterByAgent: {}, teamLeadShifts: [] };
  }

  const row0 = matrix[0] || [];
  const row1 = matrix[1] || [];
  const maxCols = Math.max(row0.length, row1.length);

  // Locate agent name column on the far left (scan row1 or row0)
  let nameCol = -1;
  for (let c = 0; c < Math.min(8, maxCols); c++) {
    const h1 = normalizeHeader(row1[c]);
    const h0 = normalizeHeader(row0[c]);
    if (
      ['name', 'agentname', 'agent', 'employeename', 'employee', 'zohoname', 'flexname'].includes(h1) ||
      ['name', 'agentname', 'agent', 'employeename', 'employee', 'zohoname', 'flexname'].includes(h0)
    ) {
      nameCol = c;
      break;
    }
  }
  if (nameCol === -1) {
    // Fallback to column 0 if non-empty names exist below row 1
    nameCol = 0;
  }

  // Locate static LOB column on far left if any (before the first week block)
  let staticLobCol = -1;
  for (let c = 0; c < Math.min(8, maxCols); c++) {
    const h1 = normalizeHeader(row1[c]);
    if (h1 === 'lob' || h1 === 'role') {
      staticLobCol = c;
      break;
    }
  }

  // Find the column in Row 0 matching targetIsoDate
  let matchedDateCol = -1;
  let fallbackDateCol = -1;
  for (let c = 0; c < row0.length; c++) {
    const normDate = normalizeExcelDate(row0[c]);
    if (!normDate) continue;
    if (fallbackDateCol === -1) fallbackDateCol = c;
    if (targetIsoDate && normDate === targetIsoDate) {
      matchedDateCol = c;
      break;
    }
  }

  if (matchedDateCol === -1) {
    matchedDateCol = fallbackDateCol;
  }

  // Scan left from matchedDateCol in Row 1 to locate the nearest LOB-Week, Week TL, Schedule, Time
  let lobWeekCol = -1;
  let weekTlCol = -1;
  let scheduleCol = -1;
  let timeCol = -1;

  if (matchedDateCol !== -1) {
    for (let c = matchedDateCol - 1; c >= 0; c--) {
      const h1 = normalizeHeader(row1[c]);
      if (lobWeekCol === -1 && (h1 === 'lobweek' || h1 === 'lob')) lobWeekCol = c;
      if (weekTlCol === -1 && (h1 === 'weektl' || h1 === 'tl' || h1 === 'teamlead')) weekTlCol = c;
      if (scheduleCol === -1 && h1 === 'schedule') scheduleCol = c;
      if (timeCol === -1 && h1 === 'time') timeCol = c;
      // Stop once we have moved past all 4 metadata columns (e.g., if we hit a previous Sunday/date column)
      if (c < matchedDateCol - 1 && normalizeExcelDate(row0[c])) {
        break;
      }
      if (lobWeekCol !== -1 && weekTlCol !== -1 && scheduleCol !== -1 && timeCol !== -1) {
        break;
      }
    }
  }

  const weeklyRosterByAgent: Record<string, WeeklyRosterEntry> = {};
  const teamLeadShifts: TeamLeadShift[] = [];

  for (let r = 2; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row) continue;

    const agentName = cellToString(row[nameCol]);
    if (!agentName) continue;

    const lobWeekVal = lobWeekCol !== -1 ? cellToString(row[lobWeekCol]) : '';
    const staticLobVal = staticLobCol !== -1 ? cellToString(row[staticLobCol]) : '';
    const effectiveLob = lobWeekVal || staticLobVal;
    const weekTL = weekTlCol !== -1 ? cellToString(row[weekTlCol]) : '';
    const schedule = scheduleCol !== -1 ? cellToString(row[scheduleCol]) : '';
    const weeklyTime = timeCol !== -1 ? cellToString(row[timeCol]) : '';
    const dayShift = matchedDateCol !== -1 ? cellToString(row[matchedDateCol]) : '';

    const isRingfence = effectiveLob.toLowerCase().includes('ringfence');
    const key = normalizeNameKey(agentName);

    weeklyRosterByAgent[key] = {
      agentName,
      weekTL,
      schedule,
      time: weeklyTime,
      lobWeek: effectiveLob,
      dayShift,
      isRingfence,
    };

    const lobNorm = effectiveLob.toLowerCase().trim();
    const staticNorm = staticLobVal.toLowerCase().trim();
    if (lobNorm === 'team lead' || staticNorm === 'team lead' || lobNorm === 'tl') {
      const dayNorm = dayShift.toLowerCase().trim();
      const isRestDay =
        !dayNorm ||
        dayNorm === 'rd' ||
        dayNorm === 'off' ||
        dayNorm === 'rest day' ||
        dayNorm === 'vl' ||
        dayNorm === 'leave' ||
        dayNorm === '-';

      teamLeadShifts.push({
        name: agentName,
        weekTL,
        lobWeek: effectiveLob || 'Team Lead',
        weeklyTime,
        dayShift: dayShift || (isRestDay ? 'RD' : weeklyTime),
        isRestDay,
        date: targetIsoDate || normalizeExcelDate(matchedDateCol !== -1 ? row0[matchedDateCol] : ''),
      });
    }
  }

  return { weeklyRosterByAgent, teamLeadShifts };
}

function parseWeeklyRosterCsv(sheet: XLSX.WorkSheet): {
  weeklyRosterByAgent: Record<string, WeeklyRosterEntry>;
  teamLeadShifts: TeamLeadShift[];
} {
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { raw: true, defval: '' });
  const weeklyRosterByAgent: Record<string, WeeklyRosterEntry> = {};
  const teamLeadShifts: TeamLeadShift[] = [];

  for (const row of rows) {
    const entries = Object.entries(row);
    const findField = (aliases: string[]): string => {
      for (const [k, v] of entries) {
        if (aliases.includes(normalizeHeader(k))) return cellToString(v);
      }
      return '';
    };

    const agentName = findField(['agentname', 'name', 'zohoname', 'employee']);
    if (!agentName) continue;

    const lobWeek = findField(['lobweek', 'lob', 'role']);
    const weekTL = findField(['weektl', 'tl', 'teamlead']);
    const schedule = findField(['schedule']);
    const weeklyTime = findField(['time', 'shift']);
    const dayShift = findField(['dayshift', 'shift', 'time']);
    const isRingfence = lobWeek.toLowerCase().includes('ringfence');

    weeklyRosterByAgent[normalizeNameKey(agentName)] = {
      agentName,
      weekTL,
      schedule,
      time: weeklyTime,
      lobWeek,
      dayShift,
      isRingfence,
    };

    if (lobWeek.toLowerCase().trim() === 'team lead') {
      const dayNorm = dayShift.toLowerCase().trim();
      const isRestDay = !dayNorm || dayNorm === 'rd' || dayNorm === 'off' || dayNorm === '-';
      teamLeadShifts.push({
        name: agentName,
        weekTL,
        lobWeek,
        weeklyTime,
        dayShift: dayShift || (isRestDay ? 'RD' : weeklyTime),
        isRestDay,
        date: '',
      });
    }
  }

  return { weeklyRosterByAgent, teamLeadShifts };
}

function parseVLsSheet(sheet: XLSX.WorkSheet): VLRecord[] {
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  });
  if (rawMatrix.length < 2) return [];

  const headerRow = rawMatrix[0].map(normalizeHeader);
  const colIndex = (aliases: string[]): number => {
    for (const a of aliases) {
      const idx = headerRow.indexOf(a);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idxDate = colIndex(['date', 'vldate', 'leavedate']);
  const idxName = colIndex(['name', 'agentname', 'employee']);
  const idxLeaveType = colIndex(['leavetype', 'type']);
  const idxVtoHours = colIndex(['vtohours', 'hours']);
  const idxHalfShift = colIndex(['halfofshift', 'halfshift']);

  const records: VLRecord[] = [];
  for (let r = 1; r < rawMatrix.length; r++) {
    const row = rawMatrix[r];
    if (!row || row.every((c) => c === '' || c === null || c === undefined)) continue;

    const name = idxName >= 0 ? cellToString(row[idxName]) : '';
    const rawDate = idxDate >= 0 ? row[idxDate] : '';
    const date = normalizeExcelDate(rawDate);
    if (!name && !date) continue;

    records.push({
      rowIndex: r + 1,
      date,
      rawDate: cellToString(rawDate),
      name,
      leaveType: idxLeaveType >= 0 ? cellToString(row[idxLeaveType]) : '',
      vtoHours: idxVtoHours >= 0 ? cellToString(row[idxVtoHours]) : '',
      halfOfShift: idxHalfShift >= 0 ? cellToString(row[idxHalfShift]) : '',
    });
  }

  return records;
}

function parseRelevantDetailsSheet(sheet: XLSX.WorkSheet): RelevantDetailRecord[] {
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  });
  if (rawMatrix.length < 2) return [];

  const headerRow = rawMatrix[0].map(normalizeHeader);
  const colIndex = (aliases: string[]): number => {
    for (const a of aliases) {
      const idx = headerRow.indexOf(a);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idxZoho = colIndex(['zohoname', 'zoho', 'fullname']);
  const idxZd = colIndex(['zdname', 'zendeskname', 'zd']);
  const idxEmail = colIndex(['flexemail', 'email']);
  const idxLob = colIndex(['lob', 'role']);
  const idxSite = colIndex(['site', 'location']);
  const idxTeam = colIndex(['team', 'teamname', 'tl']);

  const records: RelevantDetailRecord[] = [];
  for (let r = 1; r < rawMatrix.length; r++) {
    const row = rawMatrix[r];
    if (!row || row.every((c) => c === '' || c === null || c === undefined)) continue;

    const zohoName = idxZoho >= 0 ? cellToString(row[idxZoho]) : '';
    const zdName = idxZd >= 0 ? cellToString(row[idxZd]) : '';
    const flexEmail = idxEmail >= 0 ? cellToString(row[idxEmail]) : '';
    if (!zohoName && !zdName && !flexEmail) continue;

    records.push({
      zohoName,
      zdName,
      flexEmail,
      lob: idxLob >= 0 ? cellToString(row[idxLob]) : '',
      site: idxSite >= 0 ? cellToString(row[idxSite]) : '',
      team: idxTeam >= 0 ? cellToString(row[idxTeam]) : '',
    });
  }

  return records;
}

function pickPrimaryDate(rows: MasterScheduleRow[]): { primary: string; available: string[] } {
  const counts = new Map<string, number>();
  for (const r of rows) {
    if (!r.date) continue;
    counts.set(r.date, (counts.get(r.date) || 0) + 1);
  }
  const available = Array.from(counts.keys()).sort();
  if (available.length === 0) return { primary: '', available: [] };

  let bestDate = available[0];
  let bestCount = -1;
  for (const [d, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestDate = d;
    }
  }
  return { primary: bestDate, available };
}

export async function parseScheduleFiles(
  primaryFile: File,
  secondaryRosterFile?: File | null
): Promise<{ dataset: ParsedDataset; raw2026Sheet: XLSX.WorkSheet | null }> {
  const ext = primaryFile.name.toLowerCase();
  const isCsv = ext.endsWith('.csv');

  const buffer = await primaryFile.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });

  let masterSheet: XLSX.WorkSheet | null = null;
  if (isCsv) {
    masterSheet = workbook.Sheets[workbook.SheetNames[0]] || null;
  } else {
    masterSheet =
      findSheetByName(workbook, 'MasterSchedule') ||
      findSheetByName(workbook, 'Master Schedule') ||
      workbook.Sheets[workbook.SheetNames[0]] ||
      null;
  }

  if (!masterSheet) {
    throw new Error('Uploaded file contains no readable schedule sheet.');
  }

  const masterRows = parseMasterScheduleRows(masterSheet);
  if (masterRows.length === 0) {
    throw new Error('No schedule rows were found in MasterSchedule.');
  }

  const { primary: scheduleDate, available: availableDates } = pickPrimaryDate(masterRows);

  const sheet2026 = !isCsv ? findSheetByName(workbook, '2026SCHEDULE') : null;
  const sheetVLs = !isCsv ? findSheetByName(workbook, 'VLs') : null;
  const sheetRelevant = !isCsv ? findSheetByName(workbook, 'relevantdetails') : null;

  let weeklyRosterByAgent: Record<string, WeeklyRosterEntry> = {};
  let teamLeadShifts: TeamLeadShift[] = [];
  let hasWeeklyRoster = false;

  if (sheet2026) {
    const parsed2026 = parse2026ScheduleForDate(sheet2026, scheduleDate);
    weeklyRosterByAgent = parsed2026.weeklyRosterByAgent;
    teamLeadShifts = parsed2026.teamLeadShifts;
    hasWeeklyRoster = true;
  } else if (secondaryRosterFile) {
    const secBuffer = await secondaryRosterFile.arrayBuffer();
    const secWb = XLSX.read(secBuffer, { type: 'array', cellDates: false });
    const secSheet = secWb.Sheets[secWb.SheetNames[0]];
    if (secSheet) {
      const parsedSec = parseWeeklyRosterCsv(secSheet);
      weeklyRosterByAgent = parsedSec.weeklyRosterByAgent;
      teamLeadShifts = parsedSec.teamLeadShifts;
      hasWeeklyRoster = true;
    }
  }

  const vlRecords = sheetVLs ? parseVLsSheet(sheetVLs) : [];
  const relevantDetails = sheetRelevant ? parseRelevantDetailsSheet(sheetRelevant) : [];

  const discoveredTeams = Array.from(
    new Set(masterRows.map((r) => r.teamName).filter((t) => t.length > 0))
  ).sort((a, b) => a.localeCompare(b));

  return {
    dataset: {
      sourceName: primaryFile.name,
      sourceType: isCsv ? 'csv' : 'xlsx',
      scheduleDate,
      availableDates,
      hasWeeklyRoster,
      hasVLsTab: Boolean(sheetVLs),
      hasRelevantDetails: Boolean(sheetRelevant),
      masterRows,
      weeklyRosterByAgent,
      teamLeadShifts,
      vlRecords,
      relevantDetails,
      discoveredTeams,
    },
    raw2026Sheet: sheet2026,
  };
}
