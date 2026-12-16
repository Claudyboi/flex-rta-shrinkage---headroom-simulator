import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { HealthIssue, HealthIssueType } from '../types/rta';

interface HealthCheckPanelProps {
  issues: HealthIssue[];
  hasVLsTab: boolean;
}

const TYPE_LABELS: Record<HealthIssueType, string> = {
  break_planned_collision: 'Break / Lunch Collision',
  planned_on_full_vl: 'Training on Full-Day VL',
  missing_vl_in_master: 'Missing VLs Entry',
};

export const HealthCheckPanel: React.FC<HealthCheckPanelProps> = ({
  issues,
  hasVLsTab,
}) => {
  const [filter, setFilter] = useState<'all' | HealthIssueType>('all');

  const filteredIssues =
    filter === 'all' ? issues : issues.filter((i) => i.type === filter);

  const countByType = {
    break_planned_collision: issues.filter((i) => i.type === 'break_planned_collision').length,
    planned_on_full_vl: issues.filter((i) => i.type === 'planned_on_full_vl').length,
    missing_vl_in_master: issues.filter((i) => i.type === 'missing_vl_in_master').length,
  };

  return (
    <section
      aria-label="Schedule Health Check"
      className="rounded-lg border border-slate-200 bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {issues.length === 0 ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          ) : (
            <ShieldAlert className="h-4 w-4 text-amber-600" />
          )}
          <h2 className="font-display text-sm font-bold text-slate-900">
            Schedule Health Check
          </h2>
          <span className="text-xs text-slate-500">
            {issues.length === 0
              ? 'No collisions or leave discrepancies detected'
              : `${issues.length} issue${issues.length === 1 ? '' : 's'} flagged · ${countByType.break_planned_collision} collisions · ${countByType.planned_on_full_vl} full-VL plots · ${countByType.missing_vl_in_master} VLs mismatches`}
          </span>
        </div>
      </div>

      <div className="px-4 py-4">
        {issues.length === 0 ? (
          <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>
              All evaluated schedules passed break/training collision checks, full-day VL validation
              {hasVLsTab ? ', and VLs tab cross-checks.' : '.'}
            </span>
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1 w-fit">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  filter === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({issues.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('break_planned_collision')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  filter === 'break_planned_collision'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Break Collisions ({countByType.break_planned_collision})
              </button>
              <button
                type="button"
                onClick={() => setFilter('planned_on_full_vl')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  filter === 'planned_on_full_vl'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Full-Day VL Plots ({countByType.planned_on_full_vl})
              </button>
              <button
                type="button"
                onClick={() => setFilter('missing_vl_in_master')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  filter === 'missing_vl_in_master'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Missing VLs ({countByType.missing_vl_in_master})
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto rta-scroll divide-y divide-slate-100 rounded-md border border-slate-200">
              {filteredIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="flex flex-col gap-1 px-3 py-2.5 text-xs md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        issue.severity === 'error' ? 'text-red-600' : 'text-amber-600'
                      }`}
                    />
                    <div>
                      <p className="font-semibold text-slate-900">
                        {issue.agentName}{' '}
                        <span className="font-normal text-slate-500">
                          · {issue.teamName} · {issue.role}
                        </span>
                      </p>
                      <p className="mt-0.5 text-slate-700">{issue.summary}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{issue.details}</p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-[11px] font-semibold ${
                      issue.severity === 'error' ? 'text-red-700' : 'text-amber-700'
                    }`}
                  >
                    {TYPE_LABELS[issue.type]}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
