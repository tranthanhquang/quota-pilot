import { mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../../src/storage/store.js';
import { AccountService } from '../../src/core/accounts/service.js';
import { normalizeQuota } from '../../src/core/quota/quota.js';
import { AppError } from '../../src/utils/errors.js';
import type { Identity, QuotaSnapshot } from '../../src/types/index.js';
import type { QuotaProvider } from '../../src/providers/provider.interface.js';

class FakeProvider implements QuotaProvider {
  who: Identity = { providerUserId: 'user-a', email: 'a@example.test', plan: 'plus' };
  quotas: (QuotaSnapshot | AppError)[] = [];
  readonly test = vi.fn(async () => 'OK');
  readonly logout = vi.fn(async () => undefined);
  readonly close = vi.fn(async () => undefined);
  readonly login = vi.fn(async () => this.who);
  readonly identity = vi.fn(async () => this.who);
  async quota(): Promise<QuotaSnapshot> {
    const value = this.quotas.shift();
    if (value instanceof AppError) throw value;
    return value ?? snapshot(25);
  }
}
function snapshot(used: number, resetsAt = 1893456000): QuotaSnapshot {
  return normalizeQuota({ rateLimits: { limitId: 'codex', primary: { usedPercent: used, windowDurationMins: 300, resetsAt } } });
}

let root: string;
let store: Store;
let service: AccountService;
let providers: Map<string, FakeProvider>;
let factoryCalls: string[];
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'gpt-quota-service-'));
  store = new Store(root); providers = new Map(); factoryCalls = [];
  service = new AccountService(store, root, async profile => {
    const id = basename(profile); factoryCalls.push(id);
    let provider = providers.get(id);
    if (!provider) { provider = new FakeProvider(); providers.set(id, provider); }
    return provider;
  });
});
afterEach(async () => { store.close(); await rm(root, { recursive: true, force: true }); });

describe('real SQLite and account orchestration', () => {
  it('rejects invalid login attempt IDs before creating metadata or starting a provider', async () => {
    await expect(service.login({ alias: 'invalid', attemptId: 'not-a-uuid' }, () => undefined)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(store.accounts()).toEqual([]); expect(factoryCalls).toEqual([]);
  });

  it('serializes browser logins before creating another profile and releases the shared lock', async () => {
    let release!: () => void;
    const provider = new FakeProvider();
    provider.login.mockImplementation(async () => { await new Promise<void>(resolve => { release = resolve; }); return provider.who; });
    const isolated = new AccountService(store, root, async () => provider);
    const first = isolated.login({ alias: 'browser' }, () => undefined);
    try {
      for (let i = 0; i < 100 && !release; i++) await new Promise(resolve => setTimeout(resolve, 10));
      expect(release).toBeDefined();
      await expect(isolated.login({ alias: 'must-not-exist' }, () => undefined)).rejects.toMatchObject({ code: 'LOCKED' });
      expect(store.accounts().map(a => a.alias)).toEqual(['browser']);
      expect(provider.logout).not.toHaveBeenCalled();
    } finally { release?.(); await first; }
    await expect(service.login({ alias: 'after' }, () => undefined)).resolves.toMatchObject({ alias: 'after' });
  });

  it('isolates two accounts and records comparison/reset changes for only selected account', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    const b = await service.login({ alias: 'work' }, () => undefined);
    providers.get(b.id)!.who = { providerUserId: 'user-b', email: 'b@example.test', plan: 'pro' };
    store.authenticated(b.id, providers.get(b.id)!.who);
    providers.get(a.id)!.quotas = [snapshot(25), snapshot(26, 1893459600)];
    factoryCalls.length = 0;
    const result = await service.test('personal');
    expect(result.status).toBe('completed'); expect(result.comparison?.fiveHour.usedDelta).toBe(1);
    expect(factoryCalls).toEqual([a.id]); expect(providers.get(b.id)!.test).not.toHaveBeenCalled();
    expect(store.account(a.id).lastSuccessfulRequest).not.toBeNull();
    expect(store.account(b.id).lastSuccessfulRequest).toBeNull();
    expect(store.history(a.id).map(h => h.kind)).toContain('reset_change');
    expect(store.history(b.id).map(h => h.kind)).toEqual(['login']);
  });

  it('persists metadata/history across reopen and uses safe SQL aliases', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    await service.rename(a.id, 'my-account');
    expect(() => store.account("' OR 1=1 --")).toThrow();
    await expect(service.rename(a.id, "x'; DROP TABLE accounts; --")).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    store.close(); store = new Store(root);
    expect(store.account('my-account').id).toBe(a.id); expect(store.history(a.id)).toHaveLength(1);
  });

  it('enforces confirmation and retains history while logging out only selected profile', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    const b = await service.login({ alias: 'work' }, () => undefined);
    await expect(service.logout(a.id, false)).rejects.toMatchObject({ code: 'CONFIRMATION' });
    expect(providers.get(a.id)!.logout).not.toHaveBeenCalled();
    await service.logout(a.id, true);
    expect(store.account(a.id).authStatus).toBe('logged_out'); expect(store.history(a.id)).toHaveLength(2);
    expect(store.account(b.id).authStatus).toBe('authenticated'); expect(providers.get(b.id)!.logout).not.toHaveBeenCalled();
    await expect(service.status(a.id)).rejects.toMatchObject({ code: 'AUTH' });
  });

  it('removes only chosen account/history after provider logout succeeds', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    const b = await service.login({ alias: 'work' }, () => undefined);
    providers.get(a.id)!.logout.mockRejectedValueOnce(new AppError('STORAGE'));
    await expect(service.logout(a.id, true, true)).rejects.toMatchObject({ code: 'STORAGE' });
    expect(store.account(a.id)).toBeDefined();
    await service.logout(a.id, true, true);
    expect(() => store.account(a.id)).toThrow(); expect(store.history(a.id)).toEqual([]);
    expect(store.account(b.id)).toBeDefined();
  });

  it('rejects changed identity on relogin and preserves history', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    providers.get(a.id)!.who = { providerUserId: 'user-b', email: 'b@example.test', plan: 'pro' };
    await expect(service.login({ account: a.id }, () => undefined)).rejects.toMatchObject({ code: 'IDENTITY' });
    expect(store.account(a.id).providerUserId).toBe('user-a');
    expect(store.account(a.id).authStatus).toBe('expired');
    expect(providers.get(a.id)!.logout).toHaveBeenCalledTimes(2);
  });

  it('refuses identity mismatch on status/test before quota or inference', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    providers.get(a.id)!.who.providerUserId = 'someone-else';
    await expect(service.test(a.id)).rejects.toMatchObject({ code: 'IDENTITY' });
    expect(providers.get(a.id)!.test).not.toHaveBeenCalled();
  });

  it('does not send request if before-read fails', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    providers.get(a.id)!.quotas = [new AppError('NETWORK')];
    await expect(service.test(a.id)).rejects.toMatchObject({ code: 'NETWORK' });
    expect(providers.get(a.id)!.test).not.toHaveBeenCalled();
  });

  it('records partial after-read and preserves actual successful-request timestamp', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    providers.get(a.id)!.quotas = [snapshot(25), new AppError('UPSTREAM')];
    const result = await service.test(a.id);
    expect(result).toMatchObject({ status: 'partial', after: null, comparison: null, afterErrorCode: 'UPSTREAM' });
    expect(store.account(a.id).lastSuccessfulRequest).not.toBeNull();
    expect(store.history(a.id)[0]?.kind).toBe('test_request');
  });

  it('reads quota after failed model turn, records 429 and never retries/falls back', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    providers.get(a.id)!.test.mockRejectedValueOnce(new AppError('RATE_LIMIT'));
    providers.get(a.id)!.quotas = [snapshot(100), snapshot(100)];
    const result = await service.test(a.id);
    expect(result.status).toBe('failed'); expect(result.after).not.toBeNull();
    expect(providers.get(a.id)!.test).toHaveBeenCalledTimes(1);
    expect(store.account(a.id).lastSuccessfulRequest).toBeNull();
    expect(store.history(a.id).map(h => h.kind)).toContain('rate_limit_error');
  });

  it('rolls back a transaction on failure', () => {
    expect(() => store.transaction(() => { store.create('rollback'); throw new Error('abort'); })).toThrow('abort');
    expect(store.accounts()).toEqual([]);
  });

  it('preserves local ID/history and closes provider after successful relogin', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    const relogged = await service.login({ account: a.id }, () => undefined);
    expect(relogged.id).toBe(a.id); expect(store.history(a.id).map(h => h.kind)).toEqual(['login', 'login']);
    expect(providers.get(a.id)!.logout).toHaveBeenCalledTimes(1);
    expect(providers.get(a.id)!.close).toHaveBeenCalledTimes(2);
  });

  it('forwards explicit device-auth selection without persisting its code', async () => {
    const callback = () => undefined;
    const a = await service.login({ alias: 'headless', deviceAuth: true }, callback);
    expect(providers.get(a.id)!.login).toHaveBeenCalledWith(callback, true);
    expect(store.history(a.id)[0]?.data).toEqual({ status: 'authenticated' });
  });

  it('rejects duplicate aliases without overwriting another account', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    const b = await service.login({ alias: 'work' }, () => undefined);
    await expect(service.rename(a.id, 'work')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(store.account('work').id).toBe(b.id); expect(store.accounts()).toHaveLength(2);
  });

  it('marks 401 expired and preserves authentication error history', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    providers.get(a.id)!.identity.mockRejectedValueOnce(new AppError('AUTH'));
    await expect(service.status(a.id)).rejects.toMatchObject({ code: 'AUTH' });
    expect(store.account(a.id).authStatus).toBe('expired'); expect(store.history(a.id)[0]?.kind).toBe('auth_error');
  });

  it.skipIf(process.platform === 'win32')('rejects dangling database symlink without creating its target', async () => {
    const nested = await mkdtemp(join(root, 'symlink-'));
    await symlink(join(nested, 'outside.sqlite'), join(nested, 'quota.sqlite'));
    expect(() => new Store(nested)).toThrowError(expect.objectContaining({ code: 'STORAGE' }));
  });

  it('does not persist raw provider errors, credentials or model output', async () => {
    const a = await service.login({ alias: 'personal' }, () => undefined);
    providers.get(a.id)!.test.mockRejectedValueOnce(new Error('access_token=secret refresh_token=secret'));
    await service.test(a.id);
    expect(JSON.stringify(store.history(a.id))).not.toContain('secret');
    expect((await readFile(join(root, 'quota.sqlite'))).includes(Buffer.from('refresh_token'))).toBe(false);
  });
});
