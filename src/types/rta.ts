export type LOB = 'Email' | 'Chat';

export interface MasterScheduleRow {
  rowIndex: number;
  date: string; // canonical YYYY-MM-DD
  rawDate: string;
  agentName: string;
  schedActual: string;
  teamName: string;
  role: string;
  status: string;
  schedule: string;
  shift: string;
  break1: string;
  lunch: string;
  break2: string;
  training: string;
  meeting: string;
  coaching: string;
  sme: string;
  voice: string;
  vl: string;
  absent: string;
  ot: string;
  trainingDescription: string;
  meetingDescription: string;
  supgate: string;
  floorwalk: string;
  escalation: string;
  chat: string;
  specialtask: string;
  lastUpdated: string;
}

export interface WeeklyRosterEntry {
  agentName: string;
  weekTL: string;
  schedule: string;
  time: string;
  lobWeek: string;
  dayShift: string;
  isRingfence: boolean;
}

export interface TeamLeadShift {
  name: string;
  weekTL: string;
  lobWeek: string;
  weeklyTime: string;
  dayShift: string;
  isRestDay: boolean;
  date: string;
}

export interface VLRecord {
  rowIndex: number;
  date: string;
  rawDate: string;
  name: string;
  leaveType: string;
  vtoHours: string;
  halfOfShift: string;
}

export interface RelevantDetailRecord {
  zohoName: string;
  zdName: string;
  flexEmail: string;
  lob: string;
  site: string;
  team: string;
}

export interface ParsedDataset {
  sourceName: string;
  sourceType: 'xlsx' | 'csv' | 'sample';
  scheduleDate: string; // canonical YYYY-MM-DD
  availableDates: string[];
  hasWeeklyRoster: boolean;
  hasVLsTab: boolean;
  hasRelevantDetails: boolean;
  masterRows: MasterScheduleRow[];
  weeklyRosterByAgent: Record<string, WeeklyRosterEntry>; // keyed by normalized lowercase name
  teamLeadShifts: TeamLeadShift[];
  vlRecords: VLRecord[];
  relevantDetails: RelevantDetailRecord[];
  discoveredTeams: string[];
}

export interface TimeRange {
  start: number; // 0..1440
  end: number; // 0..1440
  raw: string;
}

export interface AgentEvaluation {
  id: string;
  agentName: string;
  zohoName: string;
  zdName: string;
  flexEmail: string;
  teamName: string;
  role: string;
  lob: LOB | 'Excluded';
  lobWeek: string;
  included: boolean;
  exclusionReason: string | null;
  shiftRange: TimeRange | null;
  activeMinutesCount: number;
  // 1440-minute timelines (only for evaluated rows)
  activeMask: Uint8Array;
  breakMask: Uint8Array;
  lunchMask: Uint8Array;
  plannedMask: Uint8Array;
  totalOfflineMask: Uint8Array;
  vlAbsentMask: Uint8Array;
  breakWindow: TimeRange | null;
  lunchWindow: TimeRange | null;
  break2Window: TimeRange | null;
  plannedRanges: Array<TimeRange & { kind: 'Training' | 'Meeting' | 'Coaching'; desc?: string }>;
  vlRanges: TimeRange[];
  absentRanges: TimeRange[];
  secondaryFlags: {
    sme: string;
    voice: string;
    supgate: string;
    floorwalk: string;
    escalation: string;
    chat: string;
    specialtask: string;
    ot: string;
  };
  rawRow: MasterScheduleRow;
}

export type HealthIssueType =
  | 'break_planned_collision'
  | 'planned_on_full_vl'
  | 'missing_vl_in_master';

export interface HealthIssue {
  id: string;
  type: HealthIssueType;
  severity: 'warning' | 'error';
  agentName: string;
  teamName: string;
  role: string;
  summary: string;
  details: string;
}

export interface SurpriseBlock {
  id: string;
  label: string;
  startMin: number; // 300..1410 in 30m steps
  endMin: number; // 330..1440 in 30m steps
  emailAgents: number;
  chatAgents: number;
  enabled: boolean;
}

export type InlineAdjustments = Record<number, { email: number; chat: number }>;

export interface LobIntervalMetrics {
  schedFTE: number;
  basePlannedOffFTE: number;
  baseTotalOffFTE: number;
  blockAddedFTE: number;
  inlineAddedFTE: number;
  addedFTE: number;
  newPlannedOffFTE: number;
  newTotalOffFTE: number;
  onFloorFTE: number;
  plannedPct: number;
  totalPct: number;
  rawHeadroomFTE: number;
  maxWholeAgents: number;
  max30mAgents: number;
  isBreach: boolean;
  breachOverageFTE: number;
}

export interface HourlyIntervalResult {
  hour: number; // 5..23
  label: string; // "05:00-06:00"
  email: LobIntervalMetrics;
  chat: LobIntervalMetrics;
  combinedSchedFTE: number;
  combinedTotalOffFTE: number;
  combinedTotalPct: number;
  combinedIsBreach: boolean;
}

export interface SimulationSummary {
  intervals: HourlyIntervalResult[];
  activeEmailHC: number;
  activeChatHC: number;
  excludedCount: number;
  peakEmailOfflinePct: number;
  peakEmailHour: string;
  peakChatOfflinePct: number;
  peakChatHour: string;
  peakCombinedOfflinePct: number;
  peakCombinedHour: string;
  breachIntervalCount: number;
  evaluatedAgents: AgentEvaluation[];
  healthIssues: HealthIssue[];
}

export interface ParticipantMatchItem {
  rawToken: string;
  cleanedName: string;
  status: 'active_email' | 'active_chat' | 'off_shift' | 'excluded' | 'unmatched';
  matchedAgentName?: string;
  zdName?: string;
  flexEmail?: string;
  lobLabel?: string;
  reason?: string;
  collisions: string[];
}

export interface ParticipantPasteResult {
  emailCount: number;
  chatCount: number;
  items: ParticipantMatchItem[];
}
