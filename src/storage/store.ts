import { DatabaseSync } from 'node:sqlite';
import { chmodSync, lstatSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { parseAlias } from '../config/index.js';
import type { Account, AuthStatus, EventKind, HistoryEvent, Identity, QuotaSnapshot, Schedule } from '../types/index.js';
import { AppError } from '../utils/errors.js';

export interface StoreChange {
  accountId: string | null;
  fields: string[];
}

export class Store {
  private readonly db: DatabaseSync;
  private readonly observers = new Set<(change: StoreChange) => void>();

  constructor(root: string) {
    const path = join(root, 'quota.sqlite');
    try {
      const stat = lstatSync(path);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new AppError('STORAGE');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    this.db = new DatabaseSync(path);
    if (process.platform !== 'win32') chmodSync(path, 0o600);
    this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
    const version = this.db.prepare('PRAGMA user_version').get()?.user_version;
    if (version !== 0 && version !== 1 && version !== 2 && version !== 3 && version !== 4) { this.db.close(); throw new AppError('STORAGE'); }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY, alias TEXT NOT NULL UNIQUE,
        providerUserId TEXT, email TEXT, plan TEXT,
        authStatus TEXT NOT NULL CHECK(authStatus IN ('pending','authenticated','expired','logged_out')),
        lastLogin TEXT, lastChecked TEXT, lastSuccessfulRequest TEXT
      );
      CREATE TABLE IF NOT EXISTS snapshots (
        id INTEGER PRIMARY KEY, accountId TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        checkedAt TEXT NOT NULL, data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS snapshots_account ON snapshots(accountId, id);
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY, accountId TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        kind TEXT NOT NULL, createdAt TEXT NOT NULL, data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS history_account ON history(accountId, id);
      CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY, accountId TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        runAt TEXT NOT NULL, repeatDaily INTEGER NOT NULL CHECK(repeatDaily IN (0,1)), repeatWeekly INTEGER NOT NULL CHECK(repeatWeekly IN (0,1)),
        enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), lastRunAt TEXT,
        lastStatus TEXT CHECK(lastStatus IN ('completed','failed') OR lastStatus IS NULL),
        lastErrorCode TEXT, createdAt TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS schedules_due ON schedules(enabled, runAt);
    `);
    if (version < 2) this.db.exec('PRAGMA user_version=2;');
    if (version < 3) {
      const hasTimezone = this.db.prepare('PRAGMA table_info(schedules)').all().some(column => column.name === 'timezone');
      if (!hasTimezone) this.db.exec("ALTER TABLE schedules ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh';");
      this.db.exec('PRAGMA user_version=3;');
    }
    if (version < 4) {
      const hasWeekly = this.db.prepare('PRAGMA table_info(schedules)').all().some(column => column.name === 'repeatWeekly');
      if (!hasWeekly) this.db.exec('ALTER TABLE schedules ADD COLUMN repeatWeekly INTEGER NOT NULL DEFAULT 0;');
      this.db.exec('PRAGMA user_version=4;');
    }
  }

  subscribe(listener: (change: StoreChange) => void): () => void {
    this.observers.add(listener);
    return () => this.observers.delete(listener);
  }

  private changed(accountId: string | null, fields: string[]): void {
    queueMicrotask(() => {
      const change = { accountId, fields };
      for (const observer of this.observers) observer(change);
    });
  }

  transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = operation(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  accounts(): Account[] {
    return this.db.prepare('SELECT * FROM accounts ORDER BY alias').all() as unknown as Account[];
  }

  schedules(accountId?: string): Schedule[] {
    const rows = accountId === undefined
      ? this.db.prepare('SELECT * FROM schedules ORDER BY runAt, id').all()
      : this.db.prepare('SELECT * FROM schedules WHERE accountId=? ORDER BY runAt, id').all(accountId);
    return rows.map(row => { const repeatDaily = Boolean(row.repeatDaily); const repeatWeekly = Boolean(row.repeatWeekly); return { id: String(row.id), accountId: String(row.accountId), runAt: String(row.runAt), timezone: String(row.timezone ?? 'Asia/Ho_Chi_Minh'), repeatDaily, repeatWeekly, recurrence: repeatWeekly ? 'weekly' : repeatDaily ? 'daily' : 'once', enabled: Boolean(row.enabled), lastRunAt: row.lastRunAt == null ? null : String(row.lastRunAt), lastStatus: row.lastStatus as Schedule['lastStatus'], lastErrorCode: row.lastErrorCode == null ? null : String(row.lastErrorCode), createdAt: String(row.createdAt) }; });
  }

  schedule(id: string): Schedule {
    const row = this.db.prepare('SELECT * FROM schedules WHERE id=?').get(id);
    if (!row) throw new AppError('INVALID_INPUT');
    return this.schedules().find(item => item.id === id)!;
  }

  createSchedule(accountId: string, runAt: string, recurrence: Schedule['recurrence'] | boolean, timezone = 'Asia/Ho_Chi_Minh'): Schedule {
    const id = randomUUID();
    const repeat = typeof recurrence === 'boolean' ? (recurrence ? 'daily' : 'once') : recurrence;
    this.db.prepare('INSERT INTO schedules(id,accountId,runAt,repeatDaily,repeatWeekly,enabled,createdAt,timezone) VALUES(?,?,?,?,?,1,?,?)')
      .run(id, accountId, runAt, repeat === 'daily' ? 1 : 0, repeat === 'weekly' ? 1 : 0, new Date().toISOString(), timezone);
    this.changed(accountId, ['schedules']);
    return this.schedule(id);
  }

  claimSchedule(id: string, runAt: string, nextRunAt: string | null): boolean {
    const result = this.db.prepare('UPDATE schedules SET runAt=?,enabled=?,lastRunAt=? WHERE id=? AND enabled=1 AND runAt=?')
      .run(nextRunAt ?? runAt, nextRunAt === null ? 0 : 1, new Date().toISOString(), id, runAt);
    const changed = Number(result.changes) === 1;
    if (changed) this.changed(String(this.db.prepare('SELECT accountId FROM schedules WHERE id=?').get(id)?.accountId ?? ''), ['schedules']);
    return changed;
  }

  finishSchedule(id: string, status: Schedule['lastStatus'], errorCode: string | null): void {
    this.db.prepare('UPDATE schedules SET lastStatus=?,lastErrorCode=? WHERE id=?').run(status, errorCode, id);
    this.changed(String(this.db.prepare('SELECT accountId FROM schedules WHERE id=?').get(id)?.accountId ?? ''), ['schedules']);
  }

  removeSchedule(accountId: string, id: string): void {
    this.db.prepare('DELETE FROM schedules WHERE accountId=? AND id=?').run(accountId, id);
    this.changed(accountId, ['schedules']);
  }

  completedLogin(attemptId: string): Account | null {
    const row = this.db.prepare(`SELECT a.* FROM accounts a JOIN history h ON h.accountId=a.id
      WHERE h.kind='login' AND json_extract(h.data,'$.attemptId')=? AND a.authStatus='authenticated' LIMIT 1`).get(attemptId);
    return (row as unknown as Account | undefined) ?? null;
  }

  account(selector: string): Account {
    const row = this.db.prepare('SELECT * FROM accounts WHERE id=? OR alias=?').get(selector, selector);
    if (!row) throw new AppError('INVALID_ACCOUNT');
    return row as unknown as Account;
  }

  create(alias?: string): Account {
    const id = randomUUID();
    const name = parseAlias(alias ?? `account-${id.slice(0, 8)}`);
    this.assertAliasAvailable(name);
    this.db.prepare("INSERT INTO accounts(id,alias,authStatus) VALUES(?,?,'pending')").run(id, name);
    this.changed(id, ['account']);
    return this.account(id);
  }

  private assertAliasAvailable(alias: string, ownId?: string): void {
    const row = this.db.prepare('SELECT id FROM accounts WHERE alias=? OR id=?').get(alias, alias);
    if (row && row.id !== ownId) throw new AppError('INVALID_INPUT');
  }

  rename(id: string, alias: string): Account {
    parseAlias(alias);
    this.assertAliasAvailable(alias, id);
    this.db.prepare('UPDATE accounts SET alias=? WHERE id=?').run(alias, id);
    this.changed(id, ['alias']);
    return this.account(id);
  }

  authenticated(id: string, identity: Identity): void {
    this.db.prepare("UPDATE accounts SET providerUserId=?,email=?,plan=?,authStatus='authenticated',lastLogin=? WHERE id=?")
      .run(identity.providerUserId, identity.email, identity.plan, new Date().toISOString(), id);
    this.changed(id, ['authStatus', 'identity']);
  }

  updateIdentity(id: string, identity: Identity): void {
    this.db.prepare("UPDATE accounts SET providerUserId=COALESCE(providerUserId,?),email=?,plan=?,authStatus='authenticated' WHERE id=?")
      .run(identity.providerUserId, identity.email, identity.plan, id);
    this.changed(id, ['authStatus', 'identity']);
  }

  setAuth(id: string, status: AuthStatus): void {
    this.db.prepare('UPDATE accounts SET authStatus=? WHERE id=?').run(status, id);
    this.changed(id, ['authStatus']);
  }

  successfulRequest(id: string): void {
    this.db.prepare('UPDATE accounts SET lastSuccessfulRequest=? WHERE id=?').run(new Date().toISOString(), id);
    this.changed(id, ['lastSuccessfulRequest']);
  }

  event(id: string, kind: EventKind, data: unknown): void {
    this.db.prepare('INSERT INTO history(accountId,kind,createdAt,data) VALUES(?,?,?,?)')
      .run(id, kind, new Date().toISOString(), JSON.stringify(data));
  }

  snapshot(id: string, snapshot: QuotaSnapshot): void {
    this.transaction(() => {
      const previous = this.latest(id);
      this.db.prepare('INSERT INTO snapshots(accountId,checkedAt,data) VALUES(?,?,?)')
        .run(id, snapshot.checkedAt, JSON.stringify(snapshot));
      this.db.prepare('UPDATE accounts SET lastChecked=? WHERE id=?').run(snapshot.checkedAt, id);
      this.event(id, 'quota_check', snapshot);
      if (previous) {
        for (const window of ['fiveHour', 'weekly'] as const) {
          const before = previous[window]?.resetsAt;
          const after = snapshot[window]?.resetsAt;
          if (before != null && after != null && before !== after) this.event(id, 'reset_change', { window, before, after });
        }
      }
    });
    this.changed(id, ['quota', 'lastChecked', 'history']);
  }

  latest(id: string): QuotaSnapshot | null {
    const row = this.db.prepare('SELECT data FROM snapshots WHERE accountId=? ORDER BY id DESC LIMIT 1').get(id);
    return row ? JSON.parse(String(row.data)) as QuotaSnapshot : null;
  }

  latestAutomaticQuotaError(id: string): string | null {
    const rows = this.db.prepare('SELECT kind,data FROM history WHERE accountId=? ORDER BY id DESC LIMIT 100').all(id) as Array<{ kind: string; data: string }>;
    for (const row of rows) {
      if (row.kind === 'quota_check') return null;
      if (!['auth_error', 'rate_limit_error', 'error'].includes(row.kind)) continue;
      const data = JSON.parse(row.data) as { code?: unknown; source?: unknown };
      return data.source === 'automatic' && typeof data.code === 'string' ? data.code : null;
    }
    return null;
  }

  history(id: string, limit = 50): HistoryEvent[] {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new AppError('INVALID_INPUT');
    return this.db.prepare('SELECT * FROM history WHERE accountId=? ORDER BY id DESC LIMIT ?').all(id, limit)
      .map(row => ({ id: Number(row.id), accountId: String(row.accountId), kind: row.kind as EventKind, createdAt: String(row.createdAt), data: JSON.parse(String(row.data)) as unknown }));
  }

  remove(id: string): void { this.db.prepare('DELETE FROM accounts WHERE id=?').run(id); this.changed(id, ['account']); }
  close(): void { this.db.close(); }
}
