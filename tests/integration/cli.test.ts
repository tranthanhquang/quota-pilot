import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../../src/storage/store.js';

const exec = promisify(execFile);
const binary = resolve('dist/cli/index.js');
let root: string;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'gpt-quota-cli-')); });
afterEach(async () => { await rm(root, { recursive: true, force: true }); });
const cli = (...args: string[]) => exec(process.execPath, [binary, ...args], { env: { ...process.env, GPT_QUOTA_HOME: root }, timeout: 5000 });

describe('built CLI', () => {
  it('help and version create no data or subprocess authentication', async () => {
    const help = await cli('--help'); expect(help.stdout).toContain('status'); expect(help.stderr).toBe('');
    expect((await cli('--version')).stdout.trim()).toBe('1.12.28');
    expect((await cli('login', '--help')).stdout).toContain('--device-auth');
    expect(await readdir(root)).toEqual([]);
  });

  it('lists accounts, persists aliases and reads history offline', async () => {
    const store = new Store(root); const account = store.create('personal'); store.event(account.id, 'quota_check', { fiveHour: null }); store.close();
    expect((await cli('accounts')).stdout).toContain('personal');
    expect((await cli('alias', account.id, 'work')).stdout).toContain('work');
    expect((await cli('history', '--account', 'work')).stdout).toContain('quota_check');
    const reopened = new Store(root); try { expect(reopened.account('work').id).toBe(account.id); } finally { reopened.close(); }
  });

  it.each([['status'], ['status', '--all', '--account', 'x'], ['test'], ['history', '--account', 'x', '--limit', '0'], ['login', '--alias', 'bad/name'], ['login', '--alias', 'x', '--account', 'y']])('rejects invalid selection/options %j', async (...args) => {
    await expect(cli(...args)).rejects.toMatchObject({ code: 1 });
  });

  it('requires confirmation before spawning logout/removal', async () => {
    const store = new Store(root); const account = store.create('personal'); store.close();
    for (const command of ['logout', 'remove']) {
      await expect(cli(command, '--account', account.id)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('CONFIRMATION') });
    }
    const reopened = new Store(root); try { expect(reopened.account(account.id).authStatus).toBe('pending'); } finally { reopened.close(); }
  });

  it('reports unknown accounts without launching Codex or leaking raw errors', async () => {
    await expect(cli('status', '--account', 'missing')).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('INVALID_ACCOUNT') });
    expect(await readdir(root)).not.toContain('auth.json');
  });

  it('prints only a stable owner key on explicit web-token request', async () => {
    const first = (await cli('web-token')).stdout.trim();
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect((await cli('web-token')).stdout.trim()).toBe(first);
    expect(await readdir(root)).toEqual(['web-access-token']);
  });
});
