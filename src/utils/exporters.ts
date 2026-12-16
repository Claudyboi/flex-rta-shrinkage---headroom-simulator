import type {
  InlineAdjustments,
  ParsedDataset,
  SimulationSummary,
  SurpriseBlock,
} from '../types/rta';
import { formatDisplayDate, formatHourIntervalLabel, formatMinutes } from './timeAndDate';

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCoverageCsv(summary: SimulationSummary): string {
  const headers = [
    'Interval (EST)',
    'Email Scheduled',
    'Email On Floor (Available)',
    'Email Planned Offline %',
    'Email Total Offline %',
    'Chat Scheduled',
    'Chat On Floor (Available)',
    'Chat Planned Offline %',
    'Chat Total Offline %',
    'Total Agents Offline %',
  ];

  const rows = summary.intervals.map((row) => [
    row.label,
    row.email.schedFTE.toFixed(2),
    row.email.onFloorFTE.toFixed(2),
    `${row.email.plannedPct.toFixed(2)}%`,
    `${row.email.totalPct.toFixed(2)}%`,
    row.chat.schedFTE.toFixed(2),
    row.chat.onFloorFTE.toFixed(2),
    `${row.chat.plannedPct.toFixed(2)}%`,
    `${row.chat.totalPct.toFixed(2)}%`,
    `${row.combinedTotalPct.toFixed(2)}%`,
  ]);

  return [headers, ...rows]
    .map((line) => line.map(escapeCsvCell).join(','))
    .join('\r\n');
}

export function downloadCoverageCsv(summary: SimulationSummary, scheduleDate: string): void {
  const csv = buildCoverageCsv(summary);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateTag = scheduleDate || 'coverage';
  a.href = url;
  a.download = `flex-rta-coverage-${dateTag}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildSlackSummaryText(
  dataset: ParsedDataset,
  summary: SimulationSummary,
  blocks: SurpriseBlock[],
  inlineAdjustments: InlineAdjustments
): string {
  const enabledBlocks = blocks.filter((b) => b.enabled);
  const inlineEdits = Object.entries(inlineAdjustments)
    .filter(([, v]) => (v.email || 0) > 0 || (v.chat || 0) > 0)
    .sort(([a], [b]) => Number(a) - Number(b));

  const lines: string[] = [
    `*Flex RTA Shrinkage Summary* (${formatDisplayDate(dataset.scheduleDate)} · 05:00–00:00 EST)`,
    `Active HC: Email ${summary.activeEmailHC} | Chat ${summary.activeChatHC}`,
    `Peak Email Offline: ${summary.peakEmailOfflinePct.toFixed(2)}% (${summary.peakEmailHour})`,
    `Peak Chat Offline: ${summary.peakChatOfflinePct.toFixed(2)}% (${summary.peakChatHour})`,
    `Peak Combined Offline: ${summary.peakCombinedOfflinePct.toFixed(2)}% (${summary.peakCombinedHour})`,
    summary.breachIntervalCount === 0
      ? 'Cap Status: All 19 Hours <50.00%'
      : `Cap Status: BREACH in ${summary.breachIntervalCount} interval(s) >=50.00%`,
  ];

  if (enabledBlocks.length > 0) {
    lines.push('');
    lines.push('*Active Surprise Blocks:*');
    for (const b of enabledBlocks) {
      lines.push(
        `- ${b.label} (${formatMinutes(b.startMin)}–${formatMinutes(b.endMin, b.endMin === 1440)} EST): ${b.emailAgents} Email, ${b.chatAgents} Chat`
      );
    }
  }

  if (inlineEdits.length > 0) {
    lines.push('');
    lines.push('*Manual Row Adjustments:*');
    for (const [h, v] of inlineEdits) {
      const parts: string[] = [];
      if (v.email > 0) parts.push(`+${v.email} Email`);
      if (v.chat > 0) parts.push(`+${v.chat} Chat`);
      lines.push(`- ${formatHourIntervalLabel(Number(h))}: ${parts.join(', ')}`);
    }
  }

  if (enabledBlocks.length === 0 && inlineEdits.length === 0) {
    lines.push('Active Surprise Blocks: None (Baseline Schedule)');
  }

  return lines.join('\n');
}
