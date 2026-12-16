import React, { useMemo, useState } from 'react';
import { Search, UserCheck, Users, X } from 'lucide-react';
import type { AgentEvaluation, TeamLeadShift } from '../types/rta';
import { INTERVAL_HOURS, formatHourIntervalLabel, formatMinutes } from '../utils/timeAndDate';

interface TeamAndAgentDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  evaluatedAgents: AgentEvaluation[];
  teamLeadShifts: TeamLeadShift[];
  selectedHourFilter: number | null;
  onChangeHourFilter: (hour: number | null) => void;
}

export const TeamAndAgentDrawer: React.FC<TeamAndAgentDrawerProps> = ({
  isOpen,
  onClose,
  evaluatedAgents,
  teamLeadShifts,
  selectedHourFilter,
  onChangeHourFilter,
}) => {
  const [activeTab, setActiveTab] = useState<'agents' | 'teamleads'>('agents');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'included' | 'excluded'>('all');
  const [lobFilter, setLobFilter] = useState<'all' | 'Email' | 'Chat'>('all');

  const filteredAgents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedAgents.filter((ag) => {
      if (statusFilter === 'included' && !ag.included) return false;
      if (statusFilter === 'excluded' && ag.included) return false;
      if (lobFilter !== 'all' && ag.lob !== lobFilter) return false;

      if (selectedHourFilter !== null) {
        const start = selectedHourFilter * 60;
        const end = (selectedHourFilter + 1) * 60;
        let hasActiveInHour = false;
        for (let m = start; m < end; m++) {
          if (ag.activeMask[m] === 1) {
            hasActiveInHour = true;
            break;
          }
        }
        if (!hasActiveInHour) return false;
      }

      if (!q) return true;
      return (
        ag.agentName.toLowerCase().includes(q) ||
        ag.zohoName.toLowerCase().includes(q) ||
        ag.zdName.toLowerCase().includes(q) ||
        ag.flexEmail.toLowerCase().includes(q) ||
        ag.teamName.toLowerCase().includes(q)
      );
    });
  }, [evaluatedAgents, searchQuery, statusFilter, lobFilter, selectedHourFilter]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Team Lead and Agent Timeline Drawer"
        className="flex h-full w-full max-w-3xl flex-col border-l border-slate-200 bg-white shadow-xl"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Team Leads &amp; Agent Timeline Drill-Down
            </h2>
            <p className="text-xs text-slate-500">
              Search Zoho / Zendesk / Email records, inspect 19-hour minute masks, and review 2026SCHEDULE Team Lead shifts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Drawer Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-2">
          <div className="flex items-center gap-1 rounded-md bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('agents')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-semibold transition-colors ${
                activeTab === 'agents'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Agent Directory ({evaluatedAgents.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('teamleads')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-semibold transition-colors ${
                activeTab === 'teamleads'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Team Lead Shifts ({teamLeadShifts.length})
            </button>
          </div>

          {selectedHourFilter !== null && activeTab === 'agents' && (
            <button
              type="button"
              onClick={() => onChangeHourFilter(null)}
              className="text-xs font-medium text-[#238888] hover:underline"
            >
              Filtering {formatHourIntervalLabel(selectedHourFilter)} · Clear
            </button>
          )}
        </div>

        {/* Body */}
        {activeTab === 'agents' ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Search & Filter Controls */}
            <div className="grid grid-cols-1 gap-2 border-b border-slate-100 px-5 py-3 sm:grid-cols-12">
              <div className="relative sm:col-span-5">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Zoho, ZD Name, Email, Team..."
                  className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2FA8A8] focus:outline-none focus:ring-1 focus:ring-[#2FA8A8]"
                />
              </div>
              <div className="sm:col-span-2">
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'all' | 'included' | 'excluded')
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-[#2FA8A8] focus:outline-none"
                >
                  <option value="all">All Status</option>
                  <option value="included">Active Only</option>
                  <option value="excluded">Excluded Only</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <select
                  value={lobFilter}
                  onChange={(e) => setLobFilter(e.target.value as 'all' | 'Email' | 'Chat')}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-[#2FA8A8] focus:outline-none"
                >
                  <option value="all">All LOB</option>
                  <option value="Email">Email</option>
                  <option value="Chat">Chat</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <select
                  value={selectedHourFilter === null ? '' : String(selectedHourFilter)}
                  onChange={(e) =>
                    onChangeHourFilter(e.target.value === '' ? null : Number(e.target.value))
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs text-slate-800 focus:border-[#2FA8A8] focus:outline-none"
                >
                  <option value="">All 19 Hours</option>
                  {INTERVAL_HOURS.map((h) => (
                    <option key={h} value={h}>
                      {formatHourIntervalLabel(h)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Timeline Legend */}
            <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-600">
              <span className="font-medium text-slate-700">05:00–00:00 Timeline:</span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                On Floor
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" />
                Break / Lunch
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-600" />
                Training / Meeting / Coaching
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-400" />
                VL / Absent
              </span>
            </div>

            {/* Agent List */}
            <div className="flex-1 overflow-y-auto rta-scroll divide-y divide-slate-200 px-5">
              {filteredAgents.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  No agents match the active search or filter criteria.
                </div>
              ) : (
                filteredAgents.map((ag) => {
                  const secondaryTags = Object.entries(ag.secondaryFlags)
                    .filter(([, val]) => Boolean(val && val.trim()))
                    .map(([k, val]) => `${k.toUpperCase()}: ${val}`);

                  return (
                    <div key={ag.id} className="py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <span className="text-sm font-semibold text-slate-900">
                            {ag.agentName}
                          </span>
                          {ag.zdName && ag.zdName !== ag.agentName && (
                            <span className="ml-1.5 text-xs text-slate-500">
                              (ZD: {ag.zdName})
                            </span>
                          )}
                          <span className="ml-2 text-xs text-slate-500">
                            · {ag.teamName || 'No Team'} · {ag.role}
                            {ag.flexEmail ? ` · ${ag.flexEmail}` : ''}
                          </span>
                        </div>
                        <div className="font-mono text-xs tabular-nums">
                          {ag.included ? (
                            <span className="font-semibold text-teal-700">
                              {ag.lob} · {(ag.activeMinutesCount / 60).toFixed(2)}h active
                            </span>
                          ) : (
                            <span className="font-medium text-amber-700">
                              Excluded: {ag.exclusionReason}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                        <span className="font-mono">
                          Shift: {ag.rawRow.shift || '—'}
                        </span>
                        {ag.breakWindow && (
                          <span className="font-mono">
                            B1: {formatMinutes(ag.breakWindow.start)}–{formatMinutes(ag.breakWindow.end)}
                          </span>
                        )}
                        {ag.lunchWindow && (
                          <span className="font-mono">
                            Lunch: {formatMinutes(ag.lunchWindow.start)}–{formatMinutes(ag.lunchWindow.end)}
                          </span>
                        )}
                        {ag.break2Window && (
                          <span className="font-mono">
                            B2: {formatMinutes(ag.break2Window.start)}–{formatMinutes(ag.break2Window.end)}
                          </span>
                        )}
                        {ag.plannedRanges.map((pr, i) => (
                          <span key={i} className="font-mono text-sky-700">
                            {pr.kind}: {pr.raw}
                            {pr.desc ? ` (${pr.desc})` : ''}
                          </span>
                        ))}
                      </div>

                      {secondaryTags.length > 0 && (
                        <p className="mt-1 font-mono text-[11px] text-slate-500">
                          Secondary: {secondaryTags.join(' · ')}
                        </p>
                      )}

                      {/* 19-Hour Block Visual Bar */}
                      <div
                        className="mt-2 grid grid-cols-[repeat(19,minmax(0,1fr))] gap-0.5 rounded bg-slate-100 p-0.5"
                        aria-label={`Hourly status timeline for ${ag.agentName}`}
                      >
                        {INTERVAL_HOURS.map((h) => {
                          const s = h * 60;
                          const e = (h + 1) * 60;
                          let active = 0;
                          let brk = 0;
                          let pln = 0;
                          let vl = 0;
                          for (let m = s; m < e; m++) {
                            if (ag.vlAbsentMask[m] === 1) vl++;
                            if (ag.activeMask[m] === 1) active++;
                            if (ag.breakMask[m] === 1) brk++;
                            if (ag.plannedMask[m] === 1) pln++;
                          }

                          let colorClass = 'bg-slate-200/70';
                          let label = `${formatHourIntervalLabel(h)}: Off Shift`;
                          if (vl > 0 && active === 0) {
                            colorClass = 'bg-rose-400';
                            label = `${formatHourIntervalLabel(h)}: VL/Absent`;
                          } else if (pln > 0 && pln >= brk) {
                            colorClass = 'bg-sky-600';
                            label = `${formatHourIntervalLabel(h)}: ${pln}m Planned Offline`;
                          } else if (brk > 0) {
                            colorClass = 'bg-amber-400';
                            label = `${formatHourIntervalLabel(h)}: ${brk}m Break/Lunch`;
                          } else if (active > 0) {
                            colorClass = 'bg-emerald-500';
                            label = `${formatHourIntervalLabel(h)}: ${active}m On Floor`;
                          }

                          return (
                            <div
                              key={h}
                              title={label}
                              className={`h-2.5 rounded-[1px] ${colorClass}`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto rta-scroll p-5">
            {teamLeadShifts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                No Team Lead rows were found in 2026SCHEDULE or Weekly Roster for the active date.
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Team Lead</th>
                      <th className="px-3 py-2 font-semibold">Weekly Time</th>
                      <th className="px-3 py-2 font-semibold">Active Date Shift</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {teamLeadShifts.map((tl) => (
                      <tr key={tl.name} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-medium text-slate-900">{tl.name}</td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600">
                          {tl.weeklyTime || '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold tabular-nums text-slate-900">
                          {tl.dayShift}
                        </td>
                        <td className="px-3 py-2.5">
                          {tl.isRestDay ? (
                            <span className="font-semibold text-slate-500">RD / Off</span>
                          ) : (
                            <span className="font-semibold text-emerald-700">Scheduled</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
