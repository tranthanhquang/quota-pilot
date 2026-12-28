import type { AccountService } from '../core/accounts/service.js';
import type { Schedule } from '../types/index.js';
import type { Store } from '../storage/store.js';
import { safeError } from '../utils/errors.js';
import { nextDailyRun as nextTimezoneDailyRun, nextWeeklyRun as nextTimezoneWeeklyRun, defaultTimezone, type SupportedTimezone } from './timezone.js';

const GRACE_MS = 60 * 1000;
const QUOTA_INTERVAL_MS = 60 * 1000;

export function nextDailyRun(runAt: string, timezone: SupportedTimezone = defaultTimezone): string {
  return nextTimezoneDailyRun(runAt, timezone);
}

export function nextWeeklyRun(runAt: string, timezone: SupportedTimezone = defaultTimezone): string {
  return nextTimezoneWeeklyRun(runAt, timezone);
}

function nextRunAfter(runAt: string, now: number, timezone: SupportedTimezone, nextRun: (runAt: string, timezone: SupportedTimezone) => string): string {
  let next = nextRun(runAt, timezone);
  while (Date.parse(next) <= now) next = nextRun(next, timezone);
  return next;
}

export class Scheduler {
  private timer: NodeJS.Timeout | undefined;
  private quotaTimer: NodeJS.Timeout | undefined;
  private running = false;
  private quotaRunning = false;

  constructor(private readonly store: Store, private readonly service: AccountService) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.tick(); }, 1000);
    this.timer.unref();
    void this.tick();
    this.quotaTimer = setInterval(() => { void this.refreshQuota(); }, QUOTA_INTERVAL_MS);
    this.quotaTimer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    if (this.quotaTimer) clearInterval(this.quotaTimer);
    this.quotaTimer = undefined;
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const now = Date.now();
      for (const schedule of this.store.schedules().filter(item => item.enabled && Date.parse(item.runAt) <= now)) {
        if (this.store.account(schedule.accountId).authStatus !== 'authenticated') {
          if (this.store.claimSchedule(schedule.id, schedule.runAt, null)) this.store.finishSchedule(schedule.id, 'failed', 'AUTH');
          continue;
        }
        const stale = now - Date.parse(schedule.runAt) > GRACE_MS;
        const timezone = schedule.timezone as SupportedTimezone;
        const repeating = schedule.recurrence !== 'once';
        const nextRun = schedule.recurrence === 'weekly' ? nextWeeklyRun : nextDailyRun;
        const next = repeating ? (stale ? nextRunAfter(schedule.runAt, now, timezone, nextRun) : nextRun(schedule.runAt, timezone)) : null;
        if (!this.store.claimSchedule(schedule.id, schedule.runAt, stale && repeating ? next : stale ? null : next)) continue;
        if (stale) continue;
        await this.execute(schedule);
      }
    } finally { this.running = false; }
  }

  private async execute(schedule: Schedule): Promise<void> {
    try {
      await this.service.test(schedule.accountId);
      this.store.finishSchedule(schedule.id, 'completed', null);
    } catch (error) {
      const safe = safeError(error);
      this.store.finishSchedule(schedule.id, 'failed', safe.code);
    }
  }

  private async refreshQuota(): Promise<void> {
    if (this.quotaRunning) return;
    this.quotaRunning = true;
    try {
      const now = Date.now();
      for (const account of this.store.accounts().filter(item => item.authStatus === 'authenticated')) {
        if (account.lastChecked && now - Date.parse(account.lastChecked) < QUOTA_INTERVAL_MS) continue;
        try { await this.service.status(account.id, 'automatic'); }
        catch (error) { if (safeError(error).code !== 'LOCKED') continue; }
      }
    } finally { this.quotaRunning = false; }
  }
}
