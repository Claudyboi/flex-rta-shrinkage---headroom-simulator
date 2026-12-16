import React, { useEffect, useMemo, useState } from 'react';
import type * as XLSX from 'xlsx';
import {
  Check,
  Copy,
  Download,
  Upload,
  Users,
} from 'lucide-react';
import type {
  InlineAdjustments,
  ParsedDataset,
  SurpriseBlock,
} from './types/rta';
import {
  DEFAULT_EXCLUDED_TEAMS,
  formatDisplayDate,
  normalizeNameKey,
} from './utils/timeAndDate';
import { parse2026ScheduleForDate, parseScheduleFiles } from './engine/parser';
import { runSimulation } from './engine/simulator';
import { createSampleDataset } from './data/sampleData';
import { buildSlackSummaryText, downloadCoverageCsv } from './utils/exporters';
import { UploadDropzone } from './components/UploadDropzone';
import { KpiBar } from './components/KpiBar';
import { SurpriseBlockBuilder } from './components/SurpriseBlockBuilder';
import { CoverageGrid } from './components/CoverageGrid';
import { ExclusionPanel } from './components/ExclusionPanel';
import { HealthCheckPanel } from './components/HealthCheckPanel';
import { TeamAndAgentDrawer } from './components/TeamAndAgentDrawer';

const EXCLUDED_TEAMS_STORAGE_KEY = 'flex_rta_excluded_teams_v1';

function loadStoredExcludedTeams(): string[] {
  try {
    const raw = localStorage.getItem(EXCLUDED_TEAMS_STORAGE_KEY);
    if (!raw) return DEFAULT_EXCLUDED_TEAMS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    }
  } catch {
    // Ignore storage read failures
  }
  return DEFAULT_EXCLUDED_TEAMS;
}

export default function App() {
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [raw2026Sheet, setRaw2026Sheet] = useState<XLSX.WorkSheet | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [excludedTeams, setExcludedTeams] = useState<string[]>(loadStoredExcludedTeams);
  const [surpriseBlocks, setSurpriseBlocks] = useState<SurpriseBlock[]>([]);
  const [inlineAdjustments, setInlineAdjustments] = useState<InlineAdjustments>({});

  const [activeTab, setActiveTab] = useState<'coverage' | 'exclusions' | 'health'>('coverage');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerHourFilter, setDrawerHourFilter] = useState<number | null>(null);

  const [slackCopied, setSlackCopied] = useState(false);
  const [csvExported, setCsvExported] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(EXCLUDED_TEAMS_STORAGE_KEY, JSON.stringify(excludedTeams));
    } catch {
      // Ignore storage write failures
    }
  }, [excludedTeams]);

  const summary = useMemo(() => {
    if (!dataset) return null;
    return runSimulation(dataset, excludedTeams, surpriseBlocks, inlineAdjustments);
  }, [dataset, excludedTeams, surpriseBlocks, inlineAdjustments]);

  const handleFilesSelected = async (
    primaryFile: File,
    secondaryRosterFile?: File | null
  ) => {
    setIsParsing(true);
    setParseError(null);
    try {
      const parsed = await parseScheduleFiles(primaryFile, secondaryRosterFile);
      setDataset(parsed.dataset);
      setRaw2026Sheet(parsed.raw2026Sheet);
      setSurpriseBlocks([]);
      setInlineAdjustments({});
      setDrawerHourFilter(null);
      setActiveTab('coverage');
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Unexpected error parsing schedule file.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleLoadSample = () => {
    setParseError(null);
    setDataset(createSampleDataset());
    setRaw2026Sheet(null);
    setSurpriseBlocks([]);
    setInlineAdjustments({});
    setDrawerHourFilter(null);
    setActiveTab('coverage');
  };

  const handleChangeScheduleDate = (newDate: string) => {
    if (!dataset) return;
    if (raw2026Sheet) {
      const updated2026 = parse2026ScheduleForDate(raw2026Sheet, newDate);
      setDataset({
        ...dataset,
        scheduleDate: newDate,
        weeklyRosterByAgent: updated2026.weeklyRosterByAgent,
        teamLeadShifts: updated2026.teamLeadShifts,
      });
    } else {
      setDataset({
        ...dataset,
        scheduleDate: newDate,
      });
    }
  };

  const handleToggleTeam = (team: string) => {
    const key = normalizeNameKey(team);
    setExcludedTeams((prev) => {
      const exists = prev.some((t) => normalizeNameKey(t) === key);
      if (exists) {
        return prev.filter((t) => normalizeNameKey(t) !== key);
      }
      return [...prev, team];
    });
  };

  const handleAddCustomTeam = (team: string) => {
    const key = normalizeNameKey(team);
    setExcludedTeams((prev) => {
      if (prev.some((t) => normalizeNameKey(t) === key)) return prev;
      return [...prev, team];
    });
  };

  const handleRestoreDefaultExclusions = () => {
    setExcludedTeams(DEFAULT_EXCLUDED_TEAMS);
  };

  const handleAddSurpriseBlock = (block: Omit<SurpriseBlock, 'id' | 'enabled'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setSurpriseBlocks((prev) => [...prev, { ...block, id, enabled: true }]);
  };

  const handleToggleBlock = (id: string) => {
    setSurpriseBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, enabled: !b.enabled } : b))
    );
  };

  const handleDeleteBlock = (id: string) => {
    setSurpriseBlocks((prev) => prev.filter((b) => b.id !== id));
  };

  const handleInlineChange = (hour: number, lob: 'email' | 'chat', value: number) => {
    setInlineAdjustments((prev) => {
      const existing = prev[hour] || { email: 0, chat: 0 };
      return {
        ...prev,
        [hour]: {
          ...existing,
          [lob]: value,
        },
      };
    });
  };

  const handleResetAllWhatIf = () => {
    setSurpriseBlocks([]);
    setInlineAdjustments({});
  };

  const hasAnyWhatIfEdits =
    surpriseBlocks.length > 0 ||
    Object.values(inlineAdjustments).some((v) => v.email > 0 || v.chat > 0);

  const handleExportCsv = () => {
    if (!summary || !dataset) return;
    downloadCoverageCsv(summary, dataset.scheduleDate);
    setCsvExported(true);
    window.setTimeout(() => setCsvExported(false), 2000);
  };

  const handleCopySlack = async () => {
    if (!summary || !dataset) return;
    const text = buildSlackSummaryText(dataset, summary, surpriseBlocks, inlineAdjustments);
    try {
      await navigator.clipboard.writeText(text);
      setSlackCopied(true);
      window.setTimeout(() => setSlackCopied(false), 2200);
    } catch {
      // Fallback copy via temporary textarea
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setSlackCopied(true);
      window.setTimeout(() => setSlackCopied(false), 2200);
    }
  };

  const handleInspectHour = (hour: number) => {
    setDrawerHourFilter(hour);
    setDrawerOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Three-Zone Top Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setDataset(null)}
            className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left hover:text-[#238888] transition-colors"
          >
            Flex RTA Shrinkage &amp; Headroom Simulator
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          {dataset && summary ? (
            <nav aria-label="Workspace Tabs" className="hidden md:flex items-center gap-6 text-sm font-medium">
              <button
                type="button"
                onClick={() => setActiveTab('coverage')}
                className={`whitespace-nowrap shrink-0 transition-colors underline-offset-8 ${
                  activeTab === 'coverage'
                    ? 'text-[#1d7575] font-semibold underline decoration-2 decoration-[#2FA8A8]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Coverage Grid
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('exclusions')}
                className={`whitespace-nowrap shrink-0 transition-colors underline-offset-8 ${
                  activeTab === 'exclusions'
                    ? 'text-[#1d7575] font-semibold underline decoration-2 decoration-[#2FA8A8]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Exclusions ({excludedTeams.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('health')}
                className={`whitespace-nowrap shrink-0 transition-colors underline-offset-8 ${
                  activeTab === 'health'
                    ? 'text-[#1d7575] font-semibold underline decoration-2 decoration-[#2FA8A8]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Health Check ({summary.healthIssues.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerHourFilter(null);
                  setDrawerOpen(true);
                }}
                className="whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:underline underline-offset-8 transition-colors"
              >
                Teams &amp; Agents
              </button>
            </nav>
          ) : (
            <div className="hidden md:block" />
          )}

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            {dataset ? (
              <button
                type="button"
                onClick={() => setDataset(null)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload New File
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLoadSample}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#2FA8A8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#258a8a]"
              >
                Load Sample Data
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      {!dataset || !summary ? (
        <main>
          <UploadDropzone
            onFilesSelected={handleFilesSelected}
            onLoadSample={handleLoadSample}
            isParsing={isParsing}
            error={parseError}
          />
        </main>
      ) : (
        <main className="mx-auto max-w-[1440px] space-y-4 px-6 py-5">
          {/* Workspace Context & Export Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{dataset.sourceName}</span>
              <span aria-hidden="true">·</span>
              {dataset.availableDates.length > 1 ? (
                <label className="inline-flex items-center gap-1.5">
                  <span>Date:</span>
                  <select
                    value={dataset.scheduleDate}
                    onChange={(e) => handleChangeScheduleDate(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-xs text-slate-900"
                  >
                    {dataset.availableDates.map((d) => (
                      <option key={d} value={d}>
                        {formatDisplayDate(d)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span>{formatDisplayDate(dataset.scheduleDate)}</span>
              )}
              <span aria-hidden="true">·</span>
              <span>05:00–00:00 EST</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500">
                {[
                  'MasterSchedule',
                  dataset.hasWeeklyRoster ? '2026SCHEDULE / Roster' : null,
                  dataset.hasVLsTab ? 'VLs' : null,
                  dataset.hasRelevantDetails ? 'relevantdetails' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDrawerHourFilter(null);
                  setDrawerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Users className="h-3.5 w-3.5 text-slate-500" />
                TLs &amp; Agents ({summary.evaluatedAgents.length})
              </button>

              <button
                type="button"
                onClick={handleCopySlack}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
              >
                {slackCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied Slack Summary
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-slate-500" />
                    Copy Summary for Slack
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[#2FA8A8] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#258a8a]"
              >
                {csvExported ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    CSV Downloaded
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" />
                    Export Coverage CSV
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Mobile Tab Switcher (visible on < md screens) */}
          <div className="flex md:hidden items-center gap-1 rounded-md bg-slate-200/70 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('coverage')}
              className={`flex-1 whitespace-nowrap rounded px-2.5 py-1.5 transition-colors ${
                activeTab === 'coverage'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600'
              }`}
            >
              Coverage Grid
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('exclusions')}
              className={`flex-1 whitespace-nowrap rounded px-2.5 py-1.5 transition-colors ${
                activeTab === 'exclusions'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600'
              }`}
            >
              Exclusions ({excludedTeams.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('health')}
              className={`flex-1 whitespace-nowrap rounded px-2.5 py-1.5 transition-colors ${
                activeTab === 'health'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600'
              }`}
            >
              Health ({summary.healthIssues.length})
            </button>
          </div>

          {/* Top KPI Bar */}
          <KpiBar summary={summary} />

          {/* Active Tab View */}
          {activeTab === 'coverage' && (
            <>
              <SurpriseBlockBuilder
                blocks={surpriseBlocks}
                currentIntervals={summary.intervals}
                evaluatedAgents={summary.evaluatedAgents}
                relevantDetails={dataset.relevantDetails}
                isSampleDataset={dataset.sourceType === 'sample'}
                hasAnyWhatIfEdits={hasAnyWhatIfEdits}
                onAddBlock={handleAddSurpriseBlock}
                onToggleBlock={handleToggleBlock}
                onDeleteBlock={handleDeleteBlock}
                onClearBlocks={() => setSurpriseBlocks([])}
                onResetAllWhatIf={handleResetAllWhatIf}
              />

              <CoverageGrid
                intervals={summary.intervals}
                inlineAdjustments={inlineAdjustments}
                onInlineChange={handleInlineChange}
                onInspectHour={handleInspectHour}
              />
            </>
          )}

          {activeTab === 'exclusions' && (
            <ExclusionPanel
              discoveredTeams={dataset.discoveredTeams}
              excludedTeams={excludedTeams}
              onToggleTeam={handleToggleTeam}
              onAddCustomTeam={handleAddCustomTeam}
              onRestoreDefaults={handleRestoreDefaultExclusions}
            />
          )}

          {activeTab === 'health' && (
            <HealthCheckPanel
              issues={summary.healthIssues}
              hasVLsTab={dataset.hasVLsTab}
            />
          )}
        </main>
      )}

      {/* Team Lead & Agent Timeline Drawer */}
      {dataset && summary && (
        <TeamAndAgentDrawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          evaluatedAgents={summary.evaluatedAgents}
          teamLeadShifts={dataset.teamLeadShifts}
          selectedHourFilter={drawerHourFilter}
          onChangeHourFilter={setDrawerHourFilter}
        />
      )}
    </div>
  );
}
