export type AuthStatus = 'pending' | 'authenticated' | 'expired' | 'logged_out';

export interface Account {
  id: string;
  alias: string;
  providerUserId: string | null;
  email: string | null;
  plan: string | null;
  authStatus: AuthStatus;
  lastLogin: string | null;
  lastChecked: string | null;
  lastSuccessfulRequest: string | null;
}

export interface Identity {
  providerUserId: string | null;
  email: string | null;
  plan: string | null;
}

export interface QuotaWindow {
  usedPercent: number | null;
  remainingPercent: number | null;
  durationMins: number;
  resetsAt: string | null;
}

export interface QuotaSnapshot {
  checkedAt: string;
  bucket: string | null;
  fiveHour: QuotaWindow | null;
  weekly: QuotaWindow | null;
  limitReached: string | null;
}

export type EventKind = 'login' | 'logout' | 'quota_check' | 'test_request' | 'reset_change' | 'auth_error' | 'rate_limit_error' | 'error';

export interface Schedule {
  id: string;
  accountId: string;
  runAt: string;
  timezone: string;
  repeatDaily: boolean;
  repeatWeekly: boolean;
  recurrence: 'once' | 'daily' | 'weekly';
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: 'completed' | 'failed' | null;
  lastErrorCode: string | null;
  createdAt: string;
}

export interface HistoryEvent {
  id: number;
  accountId: string;
  kind: EventKind;
  createdAt: string;
  data: unknown;
}

export interface WindowChange {
  usedDelta: number | null;
  resetChanged: boolean | null;
  beforeReset: string | null;
  afterReset: string | null;
}

export interface Comparison {
  fiveHour: WindowChange;
  weekly: WindowChange;
}

export interface TestResult {
  status: 'completed' | 'partial' | 'failed';
  response: string | null;
  errorCode: string | null;
  afterErrorCode: string | null;
  before: QuotaSnapshot;
  after: QuotaSnapshot | null;
  comparison: Comparison | null;
}
