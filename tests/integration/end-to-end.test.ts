import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { Store } from '../../src/storage/store.js';
import { AccountService } from '../../src/core/accounts/service.js';
import { RpcClient } from '../../src/providers/codex/rpc.js';
import { CodexProvider } from '../../src/providers/codex/provider.js';
import { privateDirectory } from '../../src/security/local.js';

it('service → provider → spawned JSONL process → SQLite: login, compare, logout, retained history', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gpt-quota-e2e-'));
  const store = new Store(root);
  const fixture = fileURLToPath(new URL('../fixtures/codex-server.mjs', import.meta.url));
  const profiles: string[] = [];
  const service = new AccountService(store, root, async profile => {
    profiles.push(profile); await privateDirectory(profile);
    return CodexProvider.fromTransport(new RpcClient(process.execPath, [fixture], profile, process.env, 1000), profile);
  });
  try {
    const account = await service.login({ alias: 'personal' }, () => undefined);
    const result = await service.test(account.id);
    expect(result).toMatchObject({ status: 'completed', response: 'OK', comparison: { fiveHour: { usedDelta: 1 } } });
    await service.logout(account.id, true);
    expect(profiles).toEqual(Array(3).fill(join(root, 'profiles', account.id)));
    expect(store.account(account.id).authStatus).toBe('logged_out');
    expect(store.history(account.id).map(h => h.kind)).toEqual(['logout', 'test_request', 'quota_check', 'quota_check', 'login']);
  } finally { store.close(); await rm(root, { recursive: true, force: true }); }
});
