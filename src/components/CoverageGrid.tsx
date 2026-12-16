import React from 'react';
import { AlertTriangle, Minus, Plus } from 'lucide-react';
import type { HourlyIntervalResult, InlineAdjustments, LobIntervalMetrics } from '../types/rta';

interface CoverageGridProps {
  intervals: HourlyIntervalResult[];
  inlineAdjustments: InlineAdjustments;
  onInlineChange: (hour: number, lob: 'email' | 'chat', value: number) => void;
  onInspectHour: (hour: number) => void;
}

function getHeatClass(pct: number, schedFTE: number): string {
  if (schedFTE <= 0) return 'bg-slate-50 text-slate-400';
  if (pct >= 50) return 'bg-red-800 text-white font-bold';
  if (pct >= 45) return 'bg-rose-100 text-rose-950 font-semibold';
  if (pct >= 35) return 'bg-orange-100 text-orange-950 font-semibold';
  if (pct >= 20) return 'bg-yellow-50 text-yellow-900 font-medium';
  return 'bg-emerald-50 text-emerald-900 font-medium';
}

const HeadroomCell: React.FC<{ metrics: LobIntervalMetrics; lobLabel: string }> = ({
  metrics,
  lobLabel,
}) => {
  if (metrics.schedFTE <= 0) {
    return <span className="font-mono text-xs text-slate-400">—</span>;
  }

  if (metrics.isBreach) {
    const overText =
      metrics.breachOverageFTE > 0
        ? `+${metrics.breachOverageFTE.toFixed(2)} over`
        : 'At 50.00% cap';
    return (
      <div
        className="inline-flex flex-col items-end"
        title={`${lobLabel} is at ${metrics.totalPct.toFixed(2)}% (cap is strictly <50.00%). 30m capacity: 0`}
      >
        <span className="inline-flex items-center gap-1 rounded bg-red-700 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-white">
          <AlertTriangle className="h-3 w-3" />
          BREACH
        </span>
        <span className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-red-700">
          {overText}
        </span>
      </div>
    );
  }

  return (
    <div
      className="group relative inline-flex flex-col items-end"
      title={`Strict <50% Headroom · 1-hr whole agents: +${metrics.maxWholeAgents} · 30-min straddle: +${metrics.max30mAgents} agents (${metrics.rawHeadroomFTE.toFixed(2)} FTE)`}
    >
      <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
        +{metrics.maxWholeAgents}
      </span>
      <span className="font-mono text-[11px] tabular-nums text-slate-500">
        {metrics.rawHeadroomFTE.toFixed(2)} FTE · 30m: +{metrics.max30mAgents}
      </span>
    </div>
  );
};

const InlineStepperCell: React.FC<{
  hour: number;
  lob: 'email' | 'chat';
  inlineVal: number;
  blockAdded: number;
  onChange: (hour: number, lob: 'email' | 'chat', value: number) => void;
}> = ({ hour, lob, inlineVal, blockAdded, onChange }) => {
  const step = (delta: number) => {
    const next = Math.max(0, Math.round((inlineVal + delta) * 100) / 100);
    onChange(hour, lob, next);
  };

  return (
    <div className="flex flex-col items-center gap-0.5">
      <div className="flex items-center rounded border border-slate-300 bg-white focus-within:border-[#2FA8A8] focus-within:ring-1 focus-within:ring-[#2FA8A8]">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={inlineVal <= 0}
          aria-label={`Decrease ${lob} adjustment for hour ${hour}`}
          className="px-1 py-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
        >
          <Minus className="h-3 w-3" />
        </button>
        <input
          type="number"
          min={0}
          step={0.5}
          value={inlineVal === 0 ? '' : inlineVal}
          placeholder="0"
          aria-label={`Additional ${lob} FTE for hour ${hour}`}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === '') {
              onChange(hour, lob, 0);
              return;
            }
            const parsed = Number(raw);
            if (!Number.isNaN(parsed) && parsed >= 0) {
              onChange(hour, lob, Math.round(parsed * 100) / 100);
            }
          }}
          className="w-11 bg-transparent px-1 py-0.5 text-center font-mono text-xs font-medium tabular-nums text-slate-900 placeholder:text-slate-300 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => step(1)}
          aria-label={`Increase ${lob} adjustment for hour ${hour}`}
          className="px-1 py-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>
      {blockAdded > 0 && (
        <span
          className="font-mono text-[10px] font-semibold tabular-nums text-[#1d7575]"
          title="Added by active Surprise Blocks"
        >
          +{blockAdded.toFixed(2)} blk
        </span>
      )}
    </div>
  );
};

export const CoverageGrid: React.FC<CoverageGridProps> = ({
  intervals,
  inlineAdjustments,
  onInlineChange,
  onInspectHour,
}) => {
  return (
    <section
      aria-label="19-Hour Coverage and Headroom Grid"
      className="overflow-hidden rounded-lg border border-slate-200 bg-white"
    >
      <div className="max-h-[70vh] overflow-auto rta-scroll">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-20 bg-[#2FA8A8] text-slate-950 shadow-sm">
            <tr className="border-b border-[#228585]">
              <th
                scope="col"
                className="sticky left-0 z-30 bg-[#2FA8A8] px-3 py-2.5 font-display text-xs font-bold whitespace-nowrap border-r border-[#248e8e]"
              >
                Interval (EST)
              </th>
              <th scope="col" className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap">
                Email Sched
              </th>
              <th scope="col" className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap">
                Email On Floor
              </th>
              <th scope="col" className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap">
                Email Planned %
              </th>
              <th scope="col" className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap">
                Email Total %
              </th>
              <th scope="col" className="px-2 py-2.5 text-center font-display font-bold whitespace-nowrap">
                +Email
              </th>
              <th
                scope="col"
                className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap border-r border-[#248e8e]"
              >
                Email Can Add (&lt;50%)
              </th>

              <th scope="col" className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap">
                Chat Sched
              </th>
              <th scope="col" className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap">
                Chat On Floor
              </th>
              <th scope="col" className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap">
                Chat Planned %
              </th>
              <th scope="col" className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap">
                Chat Total %
              </th>
              <th scope="col" className="px-2 py-2.5 text-center font-display font-bold whitespace-nowrap">
                +Chat
              </th>
              <th
                scope="col"
                className="px-2.5 py-2.5 text-right font-display font-bold whitespace-nowrap border-r border-[#248e8e]"
              >
                Chat Can Add (&lt;50%)
              </th>

              <th scope="col" className="px-3 py-2.5 text-right font-display font-bold whitespace-nowrap">
                Total Agents Offline %
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200">
            {intervals.map((row) => {
              const adj = inlineAdjustments[row.hour] || { email: 0, chat: 0 };
              const emailHeat = getHeatClass(row.email.totalPct, row.email.schedFTE);
              const chatHeat = getHeatClass(row.chat.totalPct, row.chat.schedFTE);
              const combinedHeat = getHeatClass(row.combinedTotalPct, row.combinedSchedFTE);

              return (
                <tr
                  key={row.hour}
                  className="transition-colors hover:bg-slate-50/90"
                >
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onInspectHour(row.hour)}
                      title="Inspect agents active in this interval"
                      className="text-left hover:text-[#1d7575] hover:underline"
                    >
                      {row.label}
                    </button>
                  </td>

                  {/* EMAIL */}
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-800">
                    {row.email.schedFTE.toFixed(2)}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {row.email.onFloorFTE.toFixed(2)}
                  </td>
                  <td
                    className={`px-2.5 py-2 text-right font-mono tabular-nums ${
                      row.email.plannedPct >= 50 ? 'bg-red-100 font-bold text-red-900' : 'text-slate-700'
                    }`}
                  >
                    {row.email.schedFTE > 0 ? `${row.email.plannedPct.toFixed(2)}%` : '—'}
                  </td>
                  <td className={`px-2.5 py-2 text-right font-mono tabular-nums ${emailHeat}`}>
                    <span className="inline-flex items-center justify-end gap-1">
                      {row.email.isBreach && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                      {row.email.schedFTE > 0 ? `${row.email.totalPct.toFixed(2)}%` : '—'}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    <InlineStepperCell
                      hour={row.hour}
                      lob="email"
                      inlineVal={adj.email}
                      blockAdded={row.email.blockAddedFTE}
                      onChange={onInlineChange}
                    />
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-1.5 text-right">
                    <HeadroomCell metrics={row.email} lobLabel="Email" />
                  </td>

                  {/* CHAT */}
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-800">
                    {row.chat.schedFTE.toFixed(2)}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {row.chat.onFloorFTE.toFixed(2)}
                  </td>
                  <td
                    className={`px-2.5 py-2 text-right font-mono tabular-nums ${
                      row.chat.plannedPct >= 50 ? 'bg-red-100 font-bold text-red-900' : 'text-slate-700'
                    }`}
                  >
                    {row.chat.schedFTE > 0 ? `${row.chat.plannedPct.toFixed(2)}%` : '—'}
                  </td>
                  <td className={`px-2.5 py-2 text-right font-mono tabular-nums ${chatHeat}`}>
                    <span className="inline-flex items-center justify-end gap-1">
                      {row.chat.isBreach && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                      {row.chat.schedFTE > 0 ? `${row.chat.totalPct.toFixed(2)}%` : '—'}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    <InlineStepperCell
                      hour={row.hour}
                      lob="chat"
                      inlineVal={adj.chat}
                      blockAdded={row.chat.blockAddedFTE}
                      onChange={onInlineChange}
                    />
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-1.5 text-right">
                    <HeadroomCell metrics={row.chat} lobLabel="Chat" />
                  </td>

                  {/* COMBINED */}
                  <td className={`px-3 py-2 text-right font-mono tabular-nums ${combinedHeat}`}>
                    <span className="inline-flex items-center justify-end gap-1">
                      {row.combinedIsBreach && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                      {row.combinedSchedFTE > 0 ? `${row.combinedTotalPct.toFixed(2)}%` : '—'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Heat map legend bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-slate-700">Heat Map:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border border-emerald-200 bg-emerald-50" />
            &lt;20%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border border-yellow-200 bg-yellow-50" />
            20–34.99%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border border-orange-200 bg-orange-100" />
            35–44.99%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border border-rose-200 bg-rose-100" />
            45–49.99%
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-red-800">
            <span className="h-3 w-3 rounded-sm bg-red-800" />
            &ge;50% Breach
          </span>
        </div>
        <span className="text-slate-500">
          Click any EST interval on the left to inspect active agents for that hour.
        </span>
      </div>
    </section>
  );
};
