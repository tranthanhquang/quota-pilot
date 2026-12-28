import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../../src/storage/store.js';
import { Scheduler, nextDailyRun, nextWeeklyRun } from '../../src/web/scheduler.js';

let root: string | undefined;
let store: Store | undefined;
afterEach(async () => { store?.close(); if (root) await rm(root, { recursive: true, force: true }); store = undefined; root = undefined; });

describe('persistent daily scheduler', () => {
  it('refreshes authenticated quota on the VPS and skips a fresh snapshot', async () => {
    root = await mkdtemp(join(tmpdir(), 'gpt-quota-scheduler-')); store = new Store(root);
    const account = store.create('quota'); store.authenticated(account.id, { providerUserId: 'u', email: 'a@example.test', plan: 'plus' });
    const snapshot = { checkedAt: new Date().toISOString(), bucket: 'primary', fiveHour: null, weekly: null, limitReached: null };
    const status = vi.fn(async (id: string) => { store!.snapshot(id, snapshot); return snapshot; });
    const scheduler = new Scheduler(store, { test: vi.fn(), status } as never);
    await (scheduler as unknown as { refreshQuota(): Promise<void> }).refreshQuota();
    await (scheduler as unknown as { refreshQuota(): Promise<void> }).refreshQuota();
    expect(status).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenCalledWith(account.id, 'automatic');
    scheduler.stop();
  });

  it('exposes the latest automatic quota error until a quota snapshot succeeds', async () => {
    root = await mkdtemp(join(tmpdir(), 'gpt-quota-scheduler-')); store = new Store(root);
    const account = store.create('quota-error'); store.authenticated(account.id, { providerUserId: 'u', email: 'a@example.test', plan: 'plus' });
    store.event(account.id, 'error', { code: 'NETWORK', source: 'automatic' });
    expect(store.latestAutomaticQuotaError(account.id)).toBe('NETWORK');
    store.snapshot(account.id, { checkedAt: new Date().toISOString(), bucket: null, fiveHour: null, weekly: null, limitReached: null });
    expect(store.latestAutomaticQuotaError(account.id)).toBeNull();
  });

  it('advances daily schedules and executes a due one-time request once', async () => {
    root = await mkdtemp(join(tmpdir(), 'gpt-quota-scheduler-')); store = new Store(root);
    const account = store.create('scheduled'); store.authenticated(account.id, { providerUserId: 'u', email: 'a@example.test', plan: 'plus' });
    const schedule = store.createSchedule(account.id, new Date(Date.now() - 500).toISOString(), false);
    const run = vi.fn(async () => undefined);
    const scheduler = new Scheduler(store, { test: run } as never);
    await (scheduler as unknown as { tick(): Promise<void> }).tick();
    expect(run).toHaveBeenCalledWith(account.id);
    expect(store.schedules(account.id).find(item => item.id === schedule.id)?.enabled).toBe(false);
    scheduler.stop();
  });

  it('calculates the next fixed 24-hour occurrence without changing the stored time', () => {
    const runAt = '2027-01-01T02:30:00.000Z';
    expect(nextDailyRun(runAt)).toBe('2027-01-02T02:30:00.000Z');
    expect(nextWeeklyRun(runAt)).toBe('2027-01-08T02:30:00.000Z');
  });

  it('pauses a due schedule when the account is no longer authenticated', async () => {
    root = await mkdtemp(join(tmpdir(), 'gpt-quota-scheduler-')); store = new Store(root);
    const account = store.create('expired');
    const schedule = store.createSchedule(account.id, new Date(Date.now() - 500).toISOString(), true);
    const run = vi.fn(async () => undefined);
    const scheduler = new Scheduler(store, { test: run } as never);
    await (scheduler as unknown as { tick(): Promise<void> }).tick();
    expect(run).not.toHaveBeenCalled();
    expect(store.schedules(account.id).find(item => item.id === schedule.id)).toMatchObject({ enabled: false, lastStatus: 'failed', lastErrorCode: 'AUTH' });
    scheduler.stop();
  });
});
