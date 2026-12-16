import React, { useState } from 'react';
import { Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_EXCLUDED_TEAMS, normalizeNameKey } from '../utils/timeAndDate';

interface ExclusionPanelProps {
  discoveredTeams: string[];
  excludedTeams: string[];
  onToggleTeam: (team: string) => void;
  onAddCustomTeam: (team: string) => void;
  onRestoreDefaults: () => void;
}

export const ExclusionPanel: React.FC<ExclusionPanelProps> = ({
  discoveredTeams,
  excludedTeams,
  onToggleTeam,
  onAddCustomTeam,
  onRestoreDefaults,
}) => {
  const [customTeamInput, setCustomTeamInput] = useState('');

  const excludedKeys = new Set(excludedTeams.map(normalizeNameKey));

  // Combine default teams + discovered teams + any custom teams without duplicates
  const allTeams = Array.from(
    new Map(
      [...DEFAULT_EXCLUDED_TEAMS, ...discoveredTeams, ...excludedTeams]
        .filter((t) => t.trim().length > 0)
        .map((t) => [normalizeNameKey(t), t])
    ).values()
  ).sort((a, b) => a.localeCompare(b));

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customTeamInput.trim();
    if (!trimmed) return;
    onAddCustomTeam(trimmed);
    setCustomTeamInput('');
  };

  return (
    <section
      aria-label="Exclusion Settings"
      className="rounded-lg border border-slate-200 bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SlidersHorizontal className="h-4 w-4 text-[#238888]" />
          <h2 className="font-display text-sm font-bold text-slate-900">
            Exclusion Settings
          </h2>
          <span className="text-xs text-slate-500">
            {excludedTeams.length} team{excludedTeams.length === 1 ? '' : 's'} excluded · Always excludes Phone, SME, Ringfence &amp; 2026SCHEDULE Ringfence
          </span>
        </div>
        <button
          type="button"
          onClick={onRestoreDefaults}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="h-3 w-3" />
          Restore 3 Default Exclusions
        </button>
      </div>

      <div className="px-4 py-4">
        <p className="text-xs text-slate-600">
          Checked teams are excluded from both Email and Chat denominators. Toggling recalculates all 19 hours and KPI metrics immediately.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {allTeams.map((team) => {
            const checked = excludedKeys.has(normalizeNameKey(team));
            const isDefault = DEFAULT_EXCLUDED_TEAMS.some(
              (d) => normalizeNameKey(d) === normalizeNameKey(team)
            );
            return (
              <label
                key={team}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs transition-colors ${
                  checked
                    ? 'border-amber-200 bg-amber-50/70 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleTeam(team)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#2FA8A8] focus:ring-[#2FA8A8]"
                  />
                  <span className="truncate font-medium">{team}</span>
                </span>
                {isDefault && (
                  <span className="shrink-0 text-[10px] font-medium text-slate-400">
                    Default
                  </span>
                )}
              </label>
            );
          })}
        </div>

        <form onSubmit={handleAdd} className="mt-4 flex max-w-md items-center gap-2">
          <input
            type="text"
            value={customTeamInput}
            onChange={(e) => setCustomTeamInput(e.target.value)}
            placeholder="Add team name to exclude..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2FA8A8] focus:outline-none focus:ring-1 focus:ring-[#2FA8A8]"
          />
          <button
            type="submit"
            disabled={!customTeamInput.trim()}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Exclude Team
          </button>
        </form>
      </div>
    </section>
  );
};
