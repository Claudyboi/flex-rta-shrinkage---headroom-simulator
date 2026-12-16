import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Users,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ClipboardPaste,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type {
  AgentEvaluation,
  HourlyIntervalResult,
  RelevantDetailRecord,
  SurpriseBlock,
} from '../types/rta';
import { formatHourIntervalLabel, formatMinutes, getHalfHourOptions } from '../utils/timeAndDate';
import { matchPastedParticipants } from '../engine/simulator';
import { SAMPLE_PASTE_PARTICIPANTS } from '../data/sampleData';

interface SurpriseBlockBuilderProps {
  blocks: SurpriseBlock[];
  currentIntervals: HourlyIntervalResult[];
  evaluatedAgents: AgentEvaluation[];
  relevantDetails: RelevantDetailRecord[];
  isSampleDataset: boolean;
  hasAnyWhatIfEdits: boolean;
  onAddBlock: (block: Omit<SurpriseBlock, 'id' | 'enabled'>) => void;
  onToggleBlock: (id: string) => void;
  onDeleteBlock: (id: string) => void;
  onClearBlocks: () => void;
  onResetAllWhatIf: () => void;
}

const START_OPTIONS = getHalfHourOptions(300, 1410); // 05:00 .. 23:30
const END_OPTIONS = getHalfHourOptions(330, 1440); // 05:30 .. 00:00

export const SurpriseBlockBuilder: React.FC<SurpriseBlockBuilderProps> = ({
  blocks,
  currentIntervals,
  evaluatedAgents,
  relevantDetails,
  isSampleDataset,
  hasAnyWhatIfEdits,
  onAddBlock,
  onToggleBlock,
  onDeleteBlock,
  onClearBlocks,
  onResetAllWhatIf,
}) => {
  const [label, setLabel] = useState('');
  const [startMin, setStartMin] = useState(750); // 12:30
  const [endMin, setEndMin] = useState(810); // 13:30
  const [emailAgents, setEmailAgents] = useState<number>(0);
  const [chatAgents, setChatAgents] = useState<number>(0);

  const [showPastePanel, setShowPastePanel] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const handleStartChange = (newStart: number) => {
    setStartMin(newStart);
    // Default end time to +60 min from Start Time (clamped to 1440)
    const defaultEnd = Math.min(1440, newStart + 60);
    setEndMin(defaultEnd);
  };

  const validEndOptions = useMemo(
    () => END_OPTIONS.filter((opt) => opt.value > startMin),
    [startMin]
  );

  // Participant paste matcher (runs live whenever pasteText or window changes)
  const pasteResult = useMemo(() => {
    if (!pasteText.trim()) return null;
    return matchPastedParticipants(
      pasteText,
      startMin,
      endMin,
      evaluatedAgents,
      relevantDetails
    );
  }, [pasteText, startMin, endMin, evaluatedAgents, relevantDetails]);

  const handleApplyPasteCounts = (text: string) => {
    setPasteText(text);
    if (!text.trim()) return;
    const res = matchPastedParticipants(
      text,
      startMin,
      endMin,
      evaluatedAgents,
      relevantDetails
    );
    setEmailAgents(res.emailCount);
    setChatAgents(res.chatCount);
  };

  // Live pre-add <50% feasibility preview across touched hours
  const preview = useMemo(() => {
    if (endMin <= startMin || (emailAgents === 0 && chatAgents === 0)) {
      return null;
    }

    const touchedHours: Array<{
      label: string;
      emailAddFTE: number;
      chatAddFTE: number;
      nextEmailPct: number;
      nextChatPct: number;
      nextCombinedPct: number;
      emailBreach: boolean;
      chatBreach: boolean;
      combinedBreach: boolean;
    }> = [];

    for (const row of currentIntervals) {
      const hStart = row.hour * 60;
      const hEnd = (row.hour + 1) * 60;
      const overlap = Math.max(0, Math.min(endMin, hEnd) - Math.max(startMin, hStart));
      if (overlap <= 0) continue;

      const factor = overlap / 60;
      const emailAddFTE = emailAgents * factor;
      const chatAddFTE = chatAgents * factor;

      const nextEmailTotalOff = row.email.newTotalOffFTE + emailAddFTE;
      const nextEmailPlannedOff = row.email.newPlannedOffFTE + emailAddFTE;
      const nextEmailPct =
        row.email.schedFTE > 0
          ? Math.round(((nextEmailTotalOff / row.email.schedFTE) * 100 + Number.EPSILON) * 100) / 100
          : 0;
      const nextEmailPlannedPct =
        row.email.schedFTE > 0
          ? Math.round(((nextEmailPlannedOff / row.email.schedFTE) * 100 + Number.EPSILON) * 100) / 100
          : 0;

      const nextChatTotalOff = row.chat.newTotalOffFTE + chatAddFTE;
      const nextChatPlannedOff = row.chat.newPlannedOffFTE + chatAddFTE;
      const nextChatPct =
        row.chat.schedFTE > 0
          ? Math.round(((nextChatTotalOff / row.chat.schedFTE) * 100 + Number.EPSILON) * 100) / 100
          : 0;
      const nextChatPlannedPct =
        row.chat.schedFTE > 0
          ? Math.round(((nextChatPlannedOff / row.chat.schedFTE) * 100 + Number.EPSILON) * 100) / 100
          : 0;

      const nextCombinedPct =
        row.combinedSchedFTE > 0
          ? Math.round(
              (((nextEmailTotalOff + nextChatTotalOff) / row.combinedSchedFTE) * 100 +
                Number.EPSILON) *
                100
            ) / 100
          : 0;

      touchedHours.push({
        label: row.label,
        emailAddFTE: Math.round(emailAddFTE * 100) / 100,
        chatAddFTE: Math.round(chatAddFTE * 100) / 100,
        nextEmailPct,
        nextChatPct,
        nextCombinedPct,
        emailBreach:
          row.email.schedFTE > 0 && (nextEmailPct >= 50 || nextEmailPlannedPct >= 50),
        chatBreach:
          row.chat.schedFTE > 0 && (nextChatPct >= 50 || nextChatPlannedPct >= 50),
        combinedBreach: row.combinedSchedFTE > 0 && nextCombinedPct >= 50,
      });
    }

    const breaches = touchedHours.filter(
      (t) => t.emailBreach || t.chatBreach || t.combinedBreach
    );
    const maxEmailPct = Math.max(0, ...touchedHours.map((t) => t.nextEmailPct));
    const maxChatPct = Math.max(0, ...touchedHours.map((t) => t.nextChatPct));

    return {
      touchedHours,
      breaches,
      staysUnder50: breaches.length === 0,
      maxEmailPct,
      maxChatPct,
    };
  }, [currentIntervals, startMin, endMin, emailAgents, chatAgents]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (endMin <= startMin || (emailAgents <= 0 && chatAgents <= 0)) return;
    onAddBlock({
      label: label.trim() || 'Surprise Block',
      startMin,
      endMin,
      emailAgents: Math.max(0, Math.floor(emailAgents)),
      chatAgents: Math.max(0, Math.floor(chatAgents)),
    });
    setLabel('');
    setEmailAgents(0);
    setChatAgents(0);
    setPasteText('');
  };

  const collisionItems = useMemo(
    () => pasteResult?.items.filter((i) => i.collisions.length > 0) || [],
    [pasteResult]
  );

  return (
    <section
      aria-label="Surprise Block Simulator"
      className="rounded-lg border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-900">
            Surprise Block Picker (30-Min &amp; 1-Hr Intervals)
          </h2>
          <p className="text-xs text-slate-500">
            Half-hour blocks distribute proportionally across touched hours (e.g., 12:30–13:30 adds 0.5 FTE per agent to each hour).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPastePanel((v) => !v)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              showPastePanel
                ? 'border-[#2FA8A8] bg-teal-50 text-[#1d7575]'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            Paste Participants (Zoho / ZD)
            {showPastePanel ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {blocks.length > 0 && (
            <button
              type="button"
              onClick={onClearBlocks}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              Clear Blocks ({blocks.length})
            </button>
          )}

          {hasAnyWhatIfEdits && (
            <button
              type="button"
              onClick={onResetAllWhatIf}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset What-If
            </button>
          )}
        </div>
      </div>

      {/* Add Block Form */}
      <form
        onSubmit={handleSubmit}
        className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end"
      >
        <div className="lg:col-span-3">
          <label htmlFor="sb-label" className="block text-xs font-medium text-slate-700">
            Block Label
          </label>
          <input
            id="sb-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g., QA Talk, DevBay, L&D Refresher"
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2FA8A8] focus:outline-none focus:ring-1 focus:ring-[#2FA8A8]"
          />
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="sb-start" className="block text-xs font-medium text-slate-700">
            Start Time (EST)
          </label>
          <select
            id="sb-start"
            value={startMin}
            onChange={(e) => handleStartChange(Number(e.target.value))}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-slate-900 focus:border-[#2FA8A8] focus:outline-none focus:ring-1 focus:ring-[#2FA8A8]"
          >
            {START_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="sb-end" className="block text-xs font-medium text-slate-700">
            End Time (EST)
          </label>
          <select
            id="sb-end"
            value={endMin}
            onChange={(e) => setEndMin(Number(e.target.value))}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-slate-900 focus:border-[#2FA8A8] focus:outline-none focus:ring-1 focus:ring-[#2FA8A8]"
          >
            {validEndOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="sb-email" className="block text-xs font-medium text-slate-700">
            Email Agents
          </label>
          <input
            id="sb-email"
            type="number"
            min={0}
            step={1}
            value={emailAgents}
            onChange={(e) => setEmailAgents(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 focus:border-[#2FA8A8] focus:outline-none focus:ring-1 focus:ring-[#2FA8A8]"
          />
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="sb-chat" className="block text-xs font-medium text-slate-700">
            Chat Agents
          </label>
          <input
            id="sb-chat"
            type="number"
            min={0}
            step={1}
            value={chatAgents}
            onChange={(e) => setChatAgents(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 focus:border-[#2FA8A8] focus:outline-none focus:ring-1 focus:ring-[#2FA8A8]"
          />
        </div>

        <div className="lg:col-span-1">
          <button
            type="submit"
            disabled={emailAgents <= 0 && chatAgents <= 0}
            className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#2FA8A8] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#258a8a] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            <Plus className="h-4 w-4" />
            Add
          </button>
        </div>
      </form>

      {/* Live Pre-Add <50% Feasibility Preview */}
      {preview && (
        <div
          className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
            preview.staysUnder50
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {preview.staysUnder50 ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            )}
            <span className="font-semibold">
              {preview.staysUnder50
                ? `Pre-Add Check: Stays <50% across all ${preview.touchedHours.length} touched interval${preview.touchedHours.length === 1 ? '' : 's'}`
                : `Pre-Add Alert: Breaches >=50% in ${preview.breaches.map((b) => b.label).join(', ')}`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
            {preview.touchedHours.map((th) => (
              <span key={th.label} className="text-[11px]">
                {th.label}: +{th.emailAddFTE}E ({th.nextEmailPct.toFixed(1)}%) · +{th.chatAddFTE}C ({th.nextChatPct.toFixed(1)}%)
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Paste Participants Panel (Zoho / Zendesk Auto-Count + Collision Flags) */}
      {showPastePanel && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#238888]" />
              <span className="text-xs font-semibold text-slate-800">
                Paste Participant List (Zoho Name, Zendesk Name, or Flex Email)
              </span>
            </div>
            {isSampleDataset && (
              <button
                type="button"
                onClick={() => handleApplyPasteCounts(SAMPLE_PASTE_PARTICIPANTS)}
                className="text-xs font-medium text-[#238888] underline-offset-2 hover:underline"
              >
                Insert sample list
              </button>
            )}
          </div>

          <div className="mt-2 grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => handleApplyPasteCounts(e.target.value)}
                placeholder={'1. Aria Santos\n2) Chloe Lim\n- Marco V.\n• noah.reyes@flexops.io'}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2FA8A8] focus:outline-none focus:ring-1 focus:ring-[#2FA8A8]"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Automatically strips list bullets &amp; numbering (<code className="font-mono">1.</code>, <code className="font-mono">2)</code>, <code className="font-mono">-</code>, <code className="font-mono">•</code>) and updates Email/Chat counts above.
              </p>
            </div>

            <div className="lg:col-span-7">
              {!pasteResult ? (
                <div className="flex h-full items-center justify-center rounded-md border border-dashed border-slate-200 bg-white px-4 py-6 text-xs text-slate-400">
                  Paste names on the left to auto-count active Email &amp; Chat agents and check for overlap collisions during{' '}
                  <span className="ml-1 font-mono font-medium text-slate-600">
                    {formatMinutes(startMin)}–{formatMinutes(endMin, endMin === 1440)}
                  </span>
                  .
                </div>
              ) : (
                <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs">
                    <span className="font-semibold text-slate-800">
                      Matched Counts: <span className="font-mono text-teal-700">{pasteResult.emailCount} Email</span> ·{' '}
                      <span className="font-mono text-teal-700">{pasteResult.chatCount} Chat</span>
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {pasteResult.items.length} unique entries checked
                    </span>
                  </div>

                  {collisionItems.length > 0 && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                        {collisionItems.length} matched agent{collisionItems.length === 1 ? '' : 's'} already have offline overlaps in {formatMinutes(startMin)}–{formatMinutes(endMin, endMin === 1440)}:
                      </p>
                      <ul className="mt-1 space-y-0.5 pl-5 text-[11px]">
                        {collisionItems.map((ci) => (
                          <li key={ci.cleanedName} className="list-disc">
                            <span className="font-medium">{ci.matchedAgentName}</span> ({ci.lobLabel}):{' '}
                            <span className="font-mono">{ci.collisions.join(' · ')}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="max-h-32 overflow-y-auto rta-scroll divide-y divide-slate-100 text-xs">
                    {pasteResult.items.map((item) => (
                      <div
                        key={item.cleanedName}
                        className="flex flex-wrap items-center justify-between gap-2 py-1"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-800">
                            {item.matchedAgentName || item.cleanedName}
                          </span>
                          {item.zdName && item.zdName !== item.matchedAgentName && (
                            <span className="text-[11px] text-slate-400">({item.zdName})</span>
                          )}
                        </div>
                        <div className="text-[11px]">
                          {item.status === 'active_email' && (
                            <span className="font-medium text-teal-700">
                              Active Email{item.collisions.length > 0 ? ` · Overlap: ${item.collisions.join(', ')}` : ''}
                            </span>
                          )}
                          {item.status === 'active_chat' && (
                            <span className="font-medium text-sky-700">
                              Active Chat{item.collisions.length > 0 ? ` · Overlap: ${item.collisions.join(', ')}` : ''}
                            </span>
                          )}
                          {item.status === 'off_shift' && (
                            <span className="text-amber-700">{item.reason}</span>
                          )}
                          {item.status === 'excluded' && (
                            <span className="text-slate-500">Excluded · {item.reason}</span>
                          )}
                          {item.status === 'unmatched' && (
                            <span className="text-red-600">{item.reason}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Active Surprise Blocks List */}
      {blocks.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {blocks.map((block) => {
            const touchedLabels: string[] = [];
            for (let h = 5; h <= 23; h++) {
              const overlap = Math.max(
                0,
                Math.min(block.endMin, (h + 1) * 60) - Math.max(block.startMin, h * 60)
              );
              if (overlap > 0) {
                const f = Math.round((overlap / 60) * 100) / 100;
                const eStr = block.emailAgents > 0 ? `${Math.round(block.emailAgents * f * 100) / 100}E` : '';
                const cStr = block.chatAgents > 0 ? `${Math.round(block.chatAgents * f * 100) / 100}C` : '';
                touchedLabels.push(
                  `${formatHourIntervalLabel(h)} (${[eStr, cStr].filter(Boolean).join('/')})`
                );
              }
            }

            return (
              <div
                key={block.id}
                className={`flex items-center gap-2.5 rounded-md border px-3 py-1.5 text-xs transition-colors ${
                  block.enabled
                    ? 'border-teal-200 bg-teal-50/60 text-slate-900'
                    : 'border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={block.enabled}
                    onChange={() => onToggleBlock(block.id)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#2FA8A8] focus:ring-[#2FA8A8]"
                  />
                  <span className="font-semibold">{block.label}</span>
                </label>
                <span className="font-mono text-[11px] tabular-nums">
                  {formatMinutes(block.startMin)}–{formatMinutes(block.endMin, block.endMin === 1440)}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  {block.emailAgents}E / {block.chatAgents}C
                </span>
                <span
                  className="hidden text-[11px] text-slate-500 xl:inline"
                  title={touchedLabels.join(' | ')}
                >
                  [{touchedLabels.join(', ')}]
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteBlock(block.id)}
                  aria-label={`Remove ${block.label}`}
                  className="ml-1 rounded p-0.5 text-slate-400 transition-colors hover:bg-white hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
