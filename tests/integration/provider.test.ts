import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RpcClient } from '../../src/providers/codex/rpc.js';
import { CodexProvider } from '../../src/providers/codex/provider.js';

const fixture = fileURLToPath(new URL('../fixtures/codex-server.mjs', import.meta.url));
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

function client(mode = 'ok', timeout = 1000): RpcClient {
  const rpc = new RpcClient(process.execPath, [fixture, mode], tmpdir(), process.env, timeout);
  cleanups.push(() => rpc.close()); return rpc;
}

describe('spawned app-server transport and provider contract', () => {
  it('handles login completion before response and checks selected loginId', async () => {
    const provider = CodexProvider.fromTransport(client(), tmpdir());
    const urls: string[] = [];
    expect(await provider.login(url => urls.push(url))).toEqual({ providerUserId: 'fixture-user', email: 'fixture@example.test', plan: 'plus' });
    expect(urls).toHaveLength(1);
  });

  it('rejects untrusted browser URL without opening it', async () => {
    const provider = CodexProvider.fromTransport(client('bad-login-url'), tmpdir());
    await expect(provider.login(() => { throw new Error('must not open'); })).rejects.toMatchObject({ code: 'PROTOCOL' });
  });

  it('uses the supported device flow and displays code only through the callback', async () => {
    const provider = CodexProvider.fromTransport(client(), tmpdir());
    const instructions: unknown[] = [];
    expect((await provider.login((url, userCode) => instructions.push({ url, userCode }), true)).providerUserId).toBe('fixture-user');
    expect(instructions).toEqual([{ url: 'https://auth.openai.com/codex/device', userCode: 'TEST-1234' }]);
  });

  it('rejects untrusted device verification URL', async () => {
    const provider = CodexProvider.fromTransport(client('bad-login-url'), tmpdir());
    await expect(provider.login(() => { throw new Error('must not display'); }, true)).rejects.toMatchObject({ code: 'PROTOCOL' });
  });

  it('reports device-code auth failure without falling back to browser flow', async () => {
    const provider = CodexProvider.fromTransport(client('login-failed'), tmpdir());
    await expect(provider.login(() => undefined, true)).rejects.toMatchObject({ code: 'AUTH' });
  });

  it('reports initial device-code403 before instructions and never falls back or leaks upstream content', async () => {
    const provider = CodexProvider.fromTransport(client('device-start-forbidden'), tmpdir());
    let displayed = false;
    try { await provider.login(() => { displayed = true; }, true); throw new Error('unexpected success'); }
    catch (error) {
      expect(error).toMatchObject({ code: 'DEVICE_AUTH_FORBIDDEN' });
      expect(String(error)).not.toContain('secret-access-token');
    }
    expect(displayed).toBe(false);
    expect((await provider.identity()).providerUserId).toBe('fixture-user');
  });

  it('supports isolated manual text request and matching completion before response', async () => {
    const provider = CodexProvider.fromTransport(client(), tmpdir());
    await expect(provider.test()).resolves.toBe('OK');
    const quota = await provider.quota(); expect(quota.fiveHour?.usedPercent).toBe(25);
  });

  it.each(['ignored-isolation', 'persistent', 'other-provider', 'inherited-instructions'])('fails closed before inference: %s', async mode => {
    const provider = CodexProvider.fromTransport(client(mode), tmpdir());
    await expect(provider.test()).rejects.toMatchObject({ code: 'UNSUPPORTED' });
    // The fixture exits 99 if a forbidden turn/start is sent; identity proves it remained alive.
    expect((await provider.identity()).providerUserId).toBe('fixture-user');
  });

  it('reports failed quota-limited turn and never retries it', async () => {
    const provider = CodexProvider.fromTransport(client('rate-limit'), tmpdir());
    await expect(provider.test()).rejects.toMatchObject({ code: 'RATE_LIMIT' });
  });

  it('blocks managed hooks before thread creation/inference', async () => {
    const provider = CodexProvider.fromTransport(client('managed-hooks'), tmpdir());
    await expect(provider.test()).rejects.toMatchObject({ code: 'MANAGED_HOOKS' });
    expect((await provider.identity()).providerUserId).toBe('fixture-user');
  });

  it('returns N/A only for explicitly unsupported quota', async () => {
    const provider = CodexProvider.fromTransport(client('quota-unsupported'), tmpdir());
    expect((await provider.quota()).fiveHour).toBeNull();
  });

  it.each([['hang', 'TIMEOUT'], ['malformed', 'PROTOCOL'], ['server-request', 'UNSUPPORTED'], ['exit', 'PROTOCOL']])('cleans up %s with safe %s', async (mode, code) => {
    await expect(client(mode, mode === 'hang' ? 250 : 2000).request('account/read')).rejects.toMatchObject({ code });
  });

  it.each([[401, 'AUTH'], [403, 'FORBIDDEN'], [429, 'RATE_LIMIT'], [500, 'UPSTREAM']])('sanitizes upstream HTTP %s', async (status, code) => {
    try { await client(`error-${status}`).request('account/read'); throw new Error('unexpected success'); }
    catch (error) {
      expect(error).toMatchObject({ code });
      expect(String(error)).not.toMatch(/secret-access-token|do-not-log/);
    }
  });
});

it.skipIf(process.env.GPT_QUOTA_REAL_CODEX !== '1')('real installed Codex smoke: private keyring-only config + unauthenticated account, no inference', async () => {
  const profile = await mkdtemp(join(tmpdir(), 'gpt-quota-real-'));
  let provider: CodexProvider | undefined;
  try {
    provider = await CodexProvider.connect(profile);
    await expect(provider.identity()).rejects.toMatchObject({ code: 'AUTH' });
  } finally { await provider?.close(); await rm(profile, { recursive: true, force: true }); }
});
