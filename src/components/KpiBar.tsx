import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { SimulationSummary } from '../types/rta';

interface KpiBarProps {
  summary: SimulationSummary;
}

export const KpiBar: React.FC<KpiBarProps> = ({ summary }) => {
  const {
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
  } = summary;

  const isHealthy = breachIntervalCount === 0;

  return (
    <section aria-label="Key Shrinkage Metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-6">
      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
        <p className="text-xs font-medium text-slate-500">Active Email HC</p>
        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
          {activeEmailHC}
        </p>
        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
          AgentE · {excludedCount} excluded total
        </p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
        <p className="text-xs font-medium text-slate-500">Active Chat HC</p>
        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
          {activeChatHC}
        </p>
        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
          AgentC · {activeEmailHC + activeChatHC} active total
        </p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
        <p className="text-xs font-medium text-slate-500">Peak Email Offline %</p>
        <p
          className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
            peakEmailOfflinePct >= 50
              ? 'text-red-700'
              : peakEmailOfflinePct >= 45
                ? 'text-orange-700'
                : 'text-slate-900'
          }`}
        >
          {peakEmailOfflinePct.toFixed(2)}%
        </p>
        <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">{peakEmailHour}</p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
        <p className="text-xs font-medium text-slate-500">Peak Chat Offline %</p>
        <p
          className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
            peakChatOfflinePct >= 50
              ? 'text-red-700'
              : peakChatOfflinePct >= 45
                ? 'text-orange-700'
                : 'text-slate-900'
          }`}
        >
          {peakChatOfflinePct.toFixed(2)}%
        </p>
        <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">{peakChatHour}</p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
        <p className="text-xs font-medium text-slate-500">Peak Combined Offline %</p>
        <p
          className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
            peakCombinedOfflinePct >= 50
              ? 'text-red-700'
              : peakCombinedOfflinePct >= 45
                ? 'text-orange-700'
                : 'text-slate-900'
          }`}
        >
          {peakCombinedOfflinePct.toFixed(2)}%
        </p>
        <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">{peakCombinedHour}</p>
      </div>

      <div
        className={`rounded-lg border px-4 py-3 ${
          isHealthy
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-red-300 bg-red-50 text-red-900'
        }`}
      >
        <p className="text-xs font-medium opacity-80">Cap Compliance (&lt;50%)</p>
        <div className="mt-1.5 flex items-center gap-2">
          {isHealthy ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
          )}
          <span className="font-display text-sm font-bold leading-tight">
            {isHealthy
              ? 'All 19 Hours <50%'
              : `${breachIntervalCount} Interval${breachIntervalCount === 1 ? '' : 's'} >=50%`}
          </span>
        </div>
        <p className="mt-1 text-xs opacity-80">
          {isHealthy ? 'Strict cap satisfied' : 'Review red cells below'}
        </p>
      </div>
    </section>
  );
};
