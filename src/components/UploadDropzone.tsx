import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Play,
  FilePlus2,
  AlertCircle,
  Clock,
  ShieldCheck,
  Calculator,
} from 'lucide-react';

interface UploadDropzoneProps {
  onFilesSelected: (primaryFile: File, secondaryRosterFile?: File | null) => Promise<void>;
  onLoadSample: () => void;
  isParsing: boolean;
  error: string | null;
}

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({
  onFilesSelected,
  onLoadSample,
  isParsing,
  error,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [primaryFile, setPrimaryFile] = useState<File | null>(null);
  const [secondaryRosterFile, setSecondaryRosterFile] = useState<File | null>(null);
  const primaryInputRef = useRef<HTMLInputElement>(null);
  const secondaryInputRef = useRef<HTMLInputElement>(null);

  const handlePrimaryPicked = async (file: File) => {
    setPrimaryFile(file);
    const isCsv = file.name.toLowerCase().endsWith('.csv');
    if (!isCsv) {
      // Single .xlsx workbook runs immediately
      await onFilesSelected(file, null);
    } else if (secondaryRosterFile) {
      await onFilesSelected(file, secondaryRosterFile);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const xlsxFile = files.find((f) => /\.xlsx?$/i.test(f.name));
    if (xlsxFile) {
      setPrimaryFile(xlsxFile);
      setSecondaryRosterFile(null);
      await onFilesSelected(xlsxFile, null);
      return;
    }

    const csvFiles = files.filter((f) => /\.csv$/i.test(f.name));
    if (csvFiles.length >= 2) {
      const rosterGuess = csvFiles.find((f) => /roster|2026|week/i.test(f.name)) || csvFiles[1];
      const masterGuess = csvFiles.find((f) => f !== rosterGuess) || csvFiles[0];
      setPrimaryFile(masterGuess);
      setSecondaryRosterFile(rosterGuess);
      await onFilesSelected(masterGuess, rosterGuess);
      return;
    }

    if (csvFiles.length === 1) {
      await handlePrimaryPicked(csvFiles[0]);
    }
  };

  const isCsvSelected = primaryFile?.name.toLowerCase().endsWith('.csv');

  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            05:00–00:00 EST Shrinkage &amp; Headroom Simulator
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Calculate exact minute-by-minute Email and Chat shrinkage without double-counting,
            audit schedule collisions, and validate surprise blocks against a strict &lt;50% headroom cap.
          </p>
        </div>
        <button
          type="button"
          onClick={onLoadSample}
          disabled={isParsing}
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#2FA8A8] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#258a8a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2FA8A8] disabled:opacity-50"
        >
          <Play className="h-4 w-4" />
          Load Sample Data
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Unable to parse schedule file</p>
            <p className="mt-0.5 text-red-700">{error}</p>
          </div>
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed bg-white p-10 text-center transition-colors ${
          isDragging
            ? 'border-[#2FA8A8] bg-teal-50/40'
            : 'border-slate-300 hover:border-slate-400'
        }`}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-[#238888]">
          <FileSpreadsheet className="h-6 w-6" />
        </div>

        <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
          Drop your Flex Schedule Workbook (.xlsx) or WorkRhythm CSV
        </h2>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-500">
          All parsing, 1,440-minute timeline calculations, and exports run 100% locally in your browser.
          No data leaves your machine.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <input
            ref={primaryInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handlePrimaryPicked(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => primaryInputRef.current?.click()}
            disabled={isParsing}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2FA8A8]"
          >
            <Upload className="h-4 w-4 text-slate-600" />
            {isParsing ? 'Parsing Schedule...' : 'Select .xlsx or Master CSV'}
          </button>

          <input
            ref={secondaryInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              setSecondaryRosterFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => secondaryInputRef.current?.click()}
            disabled={isParsing}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            <FilePlus2 className="h-4 w-4 text-slate-500" />
            {secondaryRosterFile
              ? `Roster: ${secondaryRosterFile.name}`
              : 'Optional Weekly Roster CSV'}
          </button>
        </div>

        {isCsvSelected && primaryFile && (
          <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-3 rounded-lg border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-sm text-slate-800">
            <span>
              Primary CSV ready: <strong className="font-medium">{primaryFile.name}</strong>
              {secondaryRosterFile && (
                <>
                  {' · '}Roster: <strong className="font-medium">{secondaryRosterFile.name}</strong>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => onFilesSelected(primaryFile, secondaryRosterFile)}
              disabled={isParsing}
              className="whitespace-nowrap rounded-md bg-[#2FA8A8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#258a8a]"
            >
              Run Simulation
            </button>
          </div>
        )}

        <div className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-100 pt-6 text-left md:grid-cols-3">
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#238888]" />
            <div>
              <p className="text-xs font-semibold text-slate-800">Multi-Tab .xlsx Auto-Mapping</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Reads MasterSchedule, 2026SCHEDULE Ringfence &amp; Team Leads, VLs cross-checks, and relevantdetails.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Calculator className="mt-0.5 h-4 w-4 shrink-0 text-[#238888]" />
            <div>
              <p className="text-xs font-semibold text-slate-800">Zero Double-Counting Engine</p>
              <p className="mt-0.5 text-xs text-slate-500">
                1,440-minute boolean timelines union breaks with training/meetings and enforce strict &lt;50% headroom.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#238888]" />
            <div>
              <p className="text-xs font-semibold text-slate-800">Zoho &amp; Zendesk Paste Counter</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Paste participant rosters to auto-count active Email/Chat agents and spot existing break collisions.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
