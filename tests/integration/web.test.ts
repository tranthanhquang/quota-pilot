import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createWebServer } from '../../src/web/server.js';
import { Store } from '../../src/storage/store.js';
import { normalizeQuota } from '../../src/core/quota/quota.js';
import type { ProviderFactory, QuotaProvider } from '../../src/providers/provider.interface.js';
import { upstreamError } from '../../src/utils/errors.js';
import { randomUUID } from 'node:crypto';

let root: string;
let store: Store;
let app: ReturnType<typeof createWebServer>;
let base: string;
const token = 'a'.repeat(64);
let quotaCalls: number;
let provider: QuotaProvider;
let factory: Mock<ProviderFactory>;
let finishLogin: (() => void) | undefined;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'gpt-quota-http-')); store = new Store(root); quotaCalls = 0;
  const identity = { providerUserId: 'web-user', email: 'web@example.test', plan: 'plus' };
  provider = {
    identity: vi.fn(async () => identity), login: vi.fn(async (onUrl, deviceAuth) => {
      expect(deviceAuth).toBe(false);
      onUrl('https://auth.openai.com/oauth/authorize?state=fixture&redirect_uri=http%3A%2F%2F127.0.0.1%3A1457%2Fauth%2Fcallback');
      await new Promise<void>(resolve => { finishLogin = resolve; }); return identity;
    }),
    quota: vi.fn(async () => normalizeQuota({ rateLimits: { primary: { usedPercent: 25 + quotaCalls++, windowDurationMins: 300, resetsAt: 1893456000 } } })),
    test: vi.fn(async () => 'OK'), logout: vi.fn(async () => undefined), close: vi.fn(async () => undefined),
  };
  factory = vi.fn(async () => provider);
  app = createWebServer({ store, root, factory, token, assets: new URL('../../web/', import.meta.url) });
  await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
});
afterEach(async () => { finishLogin?.(); finishLogin = undefined; await app.close(); store.close(); await rm(root, { recursive: true, force: true }); });
const api = (path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
  method, headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});
async function completed(taskId: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 100; i++) {
    const task = await (await api(`/api/tasks/${taskId}`)).json() as Record<string, unknown>;
    if (task.status === 'completed' || task.status === 'failed') return task;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('Task did not finish');
}
function authenticated(alias = 'personal') {
  const account = store.create(alias); store.authenticated(account.id, { providerUserId: 'web-user', email: 'web@example.test', plan: 'plus' }); return account;
}

describe('authenticated HTTP dashboard', () => {
  it('serves static UI and local health without opening Codex; API requires access key', async () => {
    const page = await fetch(base); expect(page.status).toBe(200); expect(await page.text()).toContain('Tài khoản của bạn');
    const favicon = await fetch(`${base}/favicon.svg`); const faviconBody = await favicon.text(); expect(favicon.status).toBe(200); expect(faviconBody).toContain('<path'); expect(faviconBody).not.toContain('data:image/png;base64');
    const logo = await fetch(`${base}/logo.svg`); const logoBody = await logo.text(); expect(logo.status).toBe(200); expect(logoBody).toContain('quotapilot'); expect(logoBody).toContain('<path'); expect(logoBody).not.toContain('data:image/png;base64'); const darkLogo = await fetch(`${base}/logo-dark.svg`); expect(darkLogo.status).toBe(200); expect(await darkLogo.text()).toContain('#d7eee5');
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect((await fetch(`${base}/health`)).status).toBe(200);
    expect((await fetch(`${base}/api/accounts`)).status).toBe(401);
    expect((await api('/api/accounts', 'GET', undefined, { Authorization: 'Bearer invalid' })).status).toBe(401);
    expect(factory).not.toHaveBeenCalled();
  });

  it('rejects cross-origin fetches and unsafe Host headers', async () => {
    expect((await api('/api/accounts', 'GET', undefined, { Origin: 'https://untrusted.example' })).status).toBe(403);
    expect((await api('/api/accounts', 'GET', undefined, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(`${base}/api/accounts`, { headers: { Host: 'untrusted.example', Authorization: `Bearer ${token}` } }, response => { response.resume(); resolve(response.statusCode); });
      request.on('error', reject); request.end();
    });
    expect(status).toBe(403);
    expect(factory).not.toHaveBeenCalled();
  });

  it('rate limits repeated requests from one client before server overload', async () => {
    let last: Response | undefined;
    for (let i = 0; i < 121; i++) last = await fetch(`${base}/health`);
    expect(last?.status).toBe(429); expect(last?.headers.get('retry-after')).toBe('60');
  });

  it('rejects duplicate account operations while the first task is active', async () => {
    const account = authenticated('dedupe'); let release!: () => void;
    provider.quota = vi.fn(async () => { await new Promise<void>(resolve => { release = resolve; }); return normalizeQuota({}); });
    const first = await api(`/api/accounts/${account.id}/status`, 'POST', {});
    for (let i = 0; i < 100 && !release; i++) await new Promise(resolve => setTimeout(resolve, 5));
    expect(release).toBeDefined();
    expect((await api(`/api/accounts/${account.id}/status`, 'POST', {})).status).toBe(409);
    release(); await completed((await first.json()).taskId);
  });

  it('allows the configured HTTPS origin without weakening auth, local access or Host/Origin guards', async () => {
    await app.close();
    app = createWebServer({ store, root, factory, token, publicOrigin: 'https://quota.example.com' });
    await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
    const status = (headers: Record<string, string>) => new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(`${base}/api/accounts`, { headers }, response => { response.resume(); resolve(response.statusCode); });
      request.on('error', reject); request.end();
    });
    const headers = { Host: 'quota.example.com', Authorization: `Bearer ${token}` };
    expect(await status({ Host: headers.Host })).toBe(401);
    expect(await status({ ...headers, Origin: 'https://quota.example.com' })).toBe(200);
    expect(await status({ ...headers, Origin: 'http://quota.example.com' })).toBe(403);
    expect(await status({ ...headers, Origin: 'https://example.com' })).toBe(403);
    expect(await status({ ...headers, 'Sec-Fetch-Site': 'cross-site' })).toBe(403);
    expect(await status({ ...headers, Host: 'untrusted.example', 'X-Forwarded-Host': headers.Host, 'X-Forwarded-Proto': 'https' })).toBe(403);
    expect(await status({ ...headers, Host: 'quota.example.com:444' })).toBe(403);
    expect(await status({ ...headers, Origin: 'https://quota.example.com', 'X-Forwarded-Host': 'untrusted.example', 'X-Forwarded-Proto': 'http' })).toBe(200);
    expect((await api('/api/accounts', 'GET', undefined, { Origin: base })).status).toBe(200);
    expect((await api('/api/accounts', 'GET', undefined, { Origin: 'https://quota.example.com' })).status).toBe(403);
    expect(factory).not.toHaveBeenCalled();
  });

  it('reads cached account quota without upstream requests or exposing the admin key', async () => {
    const a = authenticated(); store.snapshot(a.id, normalizeQuota({}));
    const response = await api('/api/accounts'); const data = await response.json();
    expect(data.accounts[0]).toMatchObject({ alias: 'personal', quota: { fiveHour: null, weekly: null } });
    expect(JSON.stringify(data)).not.toContain(token); expect(factory).not.toHaveBeenCalled();
  });

  it('streams authenticated store changes to browser subscribers', async () => {
    const response = await api('/api/events');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const reader = response.body!.getReader(); const decoder = new TextDecoder();
    const first = await reader.read(); expect(decoder.decode(first.value)).toContain(': connected');
    const account = authenticated('observer'); store.snapshot(account.id, normalizeQuota({}));
    let payload = '';
    for (let i = 0; i < 10 && !payload.includes('event: store-change'); i++) payload += decoder.decode((await reader.read()).value);
    expect(payload).toContain('event: store-change'); expect(payload).toContain(account.id);
    await reader.cancel();
  });

  it('supports browser-login task with transient URL and real SQLite history', async () => {
    const response = await api('/api/login', 'POST', { alias: 'work' }); expect(response.status).toBe(202);
    const { taskId } = await response.json();
    let task;
    for (let i = 0; i < 100; i++) {
      task = await (await api(`/api/tasks/${taskId}`)).json();
      if (task.status === 'awaiting_auth') break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(task.instructions).toEqual({ url: 'https://auth.openai.com/oauth/authorize?state=fixture&redirect_uri=http%3A%2F%2F127.0.0.1%3A1457%2Fauth%2Fcallback' });
    finishLogin?.();
    const done = await completed(taskId); expect(done.status).toBe('completed'); expect(done.instructions).toBeUndefined();
    expect(store.account('work').authStatus).toBe('authenticated');
    expect(JSON.stringify(store.history(store.account('work').id))).not.toMatch(/state=fixture|authUrl|redirect_uri/);
    expect(provider.test).not.toHaveBeenCalled();
  });

  it('creates, lists and removes an explicit scheduled test without contacting the provider', async () => {
    const account = authenticated('scheduled');
    const create = await api(`/api/accounts/${account.id}/schedules`, 'POST', { date: '2099-01-02', time: '10:30', timezone: 'Asia/Tokyo', recurrence: 'weekly', confirmed: true });
    expect(create.status).toBe(201);
    const schedule = (await create.json()).schedule;
    expect(schedule).toMatchObject({ accountId: account.id, repeatWeekly: true, recurrence: 'weekly', enabled: true, timezone: 'Asia/Tokyo' });
    expect(new Date(schedule.runAt).toISOString()).toBe('2099-01-02T01:30:00.000Z');
    expect((await (await api(`/api/accounts/${account.id}/schedules`)).json()).schedules).toHaveLength(1);
    expect((await api(`/api/accounts/${account.id}/schedules/${schedule.id}`, 'DELETE')).status).toBe(204);
    expect((await (await api(`/api/accounts/${account.id}/schedules`)).json()).schedules).toEqual([]);
    expect(factory).not.toHaveBeenCalled();
  });

  it('recovers exactly the committed login attempt after server and database reopen without upstream calls', async () => {
    const { taskId } = await (await api('/api/login', 'POST', { alias: 'restart' })).json();
    for (let i = 0; i < 100 && !finishLogin; i++) await new Promise(resolve => setTimeout(resolve, 10));
    finishLogin?.(); const original = await completed(taskId);
    const account = store.account('restart');
    await app.close(); store.close(); store = new Store(root);
    app = createWebServer({ store, root, factory, token });
    await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
    factory.mockClear();
    const response = await api(`/api/tasks/${taskId}`);
    expect(response.status).toBe(200);
    const recovered = await response.json();
    expect(recovered).toMatchObject({ id: taskId, action: 'login', status: 'completed', accountId: account.id, result: original.result });
    expect(recovered.instructions).toBeUndefined(); expect(factory).not.toHaveBeenCalled();
    expect(provider.quota).not.toHaveBeenCalled(); expect(provider.test).not.toHaveBeenCalled();
    expect((await api(`/api/tasks/${randomUUID()}`)).status).toBe(404);
  });

  it('does not infer an unrelated lost login from an already-authenticated account', async () => {
    authenticated();
    const response = await api(`/api/tasks/${randomUUID()}`);
    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe('TASK_NOT_FOUND');
    expect(factory).not.toHaveBeenCalled();
  });

  it('keeps authentication completion recoverable if provider cleanup fails after commit', async () => {
    provider.close = vi.fn(async () => { throw new Error('private cleanup details'); });
    const { taskId } = await (await api('/api/login', 'POST', { alias: 'committed' })).json();
    for (let i = 0; i < 100 && !finishLogin; i++) await new Promise(resolve => setTimeout(resolve, 10));
    finishLogin?.();
    const result = await completed(taskId);
    expect(result).toMatchObject({ status: 'completed', result: { authStatus: 'authenticated' } });
    expect(JSON.stringify(result)).not.toContain('private cleanup details');
  });

  it('does not recover an uncommitted failed login after restart from an older authenticated account', async () => {
    authenticated('older');
    provider.login = vi.fn(async () => { throw new Error('login did not commit'); });
    const { taskId } = await (await api('/api/login', 'POST', { alias: 'failed' })).json();
    expect((await completed(taskId)).status).toBe('failed');
    await app.close(); store.close(); store = new Store(root);
    app = createWebServer({ store, root, factory, token });
    await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
    factory.mockClear();
    expect((await api(`/api/tasks/${taskId}`)).status).toBe(404);
    expect(store.account('older').authStatus).toBe('authenticated');
    expect(factory).not.toHaveBeenCalled();
  });

  it('keeps a rejected device-code login failed, records only the safe code and never infers authentication', async () => {
    provider.login = vi.fn(async () => { throw upstreamError({ message: 'failed to request device code: device code request failed with status 403 Forbidden secret-token' }); });
    const response = await api('/api/login', 'POST', { alias: 'blocked' });
    expect(response.status).toBe(202);
    const result = await completed((await response.json()).taskId);
    expect(result).toMatchObject({ status: 'failed', error: { code: 'DEVICE_AUTH_FORBIDDEN' } });
    expect(result.instructions).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain('secret-token');
    expect(store.account('blocked').authStatus).toBe('pending');
    expect(store.history(store.account('blocked').id)[0]?.data).toEqual({ code: 'DEVICE_AUTH_FORBIDDEN' });
    expect(provider.login).toHaveBeenCalledTimes(1);
    expect(provider.test).not.toHaveBeenCalled();
    expect(provider.close).toHaveBeenCalledTimes(1);
  });

  it('requires explicit confirmation for test/logout/remove and rejects extra prompt fields', async () => {
    const a = authenticated();
    for (const [path, method, body] of [[`/api/accounts/${a.id}/test`, 'POST', {}], [`/api/accounts/${a.id}/logout`, 'POST', { confirmed: false }], [`/api/accounts/${a.id}`, 'DELETE', {}], [`/api/accounts/${a.id}/test`, 'POST', { confirmed: true, prompt: 'do something else' }]] as const) {
      expect((await api(path, method, body)).status).toBe(400);
    }
    expect(factory).not.toHaveBeenCalled(); expect(store.account(a.id).authStatus).toBe('authenticated');
  });

  it('refreshes chosen account only; confirmed test records before/after once', async () => {
    const a = authenticated(); const b = authenticated('other');
    const { taskId } = await (await api(`/api/accounts/${a.id}/test`, 'POST', { confirmed: true })).json();
    expect(await completed(taskId)).toMatchObject({ status: 'completed', result: { status: 'completed', comparison: { fiveHour: { usedDelta: 1 } } } });
    expect(provider.test).toHaveBeenCalledTimes(1); expect(provider.quota).toHaveBeenCalledTimes(2);
    expect(factory).toHaveBeenCalledWith(join(root, 'profiles', a.id));
    expect(store.account(b.id).lastSuccessfulRequest).toBeNull();
    const { taskId: statusId } = await (await api(`/api/accounts/${a.id}/status`, 'POST', {})).json();
    expect((await completed(statusId)).status).toBe('completed'); expect(provider.test).toHaveBeenCalledTimes(1);
  });

  it('renames, reads history, logs out retaining history, and removes only chosen account', async () => {
    const a = authenticated(); authenticated('other');
    expect((await api(`/api/accounts/${a.id}`, 'PATCH', { alias: 'renamed' })).status).toBe(200);
    const { taskId } = await (await api(`/api/accounts/${a.id}/logout`, 'POST', { confirmed: true })).json();
    await completed(taskId);
    expect(store.account('renamed').authStatus).toBe('logged_out');
    expect((await (await api(`/api/accounts/${a.id}/history`)).json()).events[0].kind).toBe('logout');
    const { taskId: removeId } = await (await api(`/api/accounts/${a.id}`, 'DELETE', { confirmed: true })).json();
    expect((await completed(removeId)).status).toBe('completed');
    expect(store.accounts()).toHaveLength(1); expect(store.account('other')).toBeDefined();
  });

  it('bounds invalid bodies, ids, history limits and unknown paths before side effects', async () => {
    const a = authenticated();
    expect((await api('/api/login', 'POST', { alias: '../escape' })).status).toBe(400);
    expect((await api('/api/login', 'POST', { alias: 'x'.repeat(5000) })).status).toBe(413);
    expect((await fetch(`${base}/api/login`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' }, body: '{}' })).status).toBe(415);
    expect((await api(`/api/accounts/${a.id}/history?limit=5000`)).status).toBe(400);
    expect((await api('/api/accounts/not-a-uuid/status', 'POST', {})).status).toBe(404);
    expect((await api('/api/accounts?token=wrong')).status).toBe(400);
    expect((await fetch(`${base}/package.json`)).status).toBe(404);
    expect((await api('/api/tasks/does-not-exist')).status).toBe(404); expect(factory).not.toHaveBeenCalled();
  });

  it('sanitizes unexpected provider errors in job status', async () => {
    const a = authenticated(); factory.mockRejectedValueOnce(new Error('access_token=do-not-leak'));
    const { taskId } = await (await api(`/api/accounts/${a.id}/status`, 'POST', {})).json();
    const result = await completed(taskId); expect(result.status).toBe('failed');
    expect(JSON.stringify(result)).not.toContain('do-not-leak');
  });

  it('rejects a second browser login before creating a profile or logging out an existing account', async () => {
    const existing = authenticated('existing');
    const response = await api('/api/login', 'POST', { alias: 'first' });
    expect(response.status).toBe(202);
    const { taskId } = await response.json();
    try {
      await vi.waitFor(() => expect(finishLogin).toBeDefined());
      expect((await api('/api/login', 'POST', { alias: 'overflow' })).status).toBe(409);
      expect((await api('/api/login', 'POST', { account: existing.id })).status).toBe(409);
      expect(store.accounts()).toHaveLength(2);
      expect(store.account(existing.id).authStatus).toBe('authenticated');
      expect(provider.logout).not.toHaveBeenCalled();
    } finally {
      for (let i = 0; i < 100 && !finishLogin; i++) await new Promise(resolve => setTimeout(resolve, 10));
      finishLogin?.(); await completed(taskId);
    }
  });
});
