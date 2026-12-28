import { mkdtemp, readFile, rm, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dataDirectory, parseAlias, profileDirectory } from '../../src/config/index.js';
import { codexEnvironment, prepareProfile, privateDirectory, withLock } from '../../src/security/local.js';
import { upstreamError, terminalText } from '../../src/utils/errors.js';
import { codexCommand } from '../../src/providers/codex/command.js';

const temporary: string[] = [];
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(temporary.splice(0).map(p => rm(p, { recursive: true, force: true }))); });
const temp = async () => { const p = await mkdtemp(join(tmpdir(), 'gpt-quota-unit-')); temporary.push(p); return p; };

describe('private storage and validation', () => {
  it('resolves specified OS paths and explicit override', () => {
    expect(dataDirectory('darwin', {}, '/home/user')).toBe(join('/home/user', 'Library', 'Application Support', 'gpt-quota-manager'));
    expect(dataDirectory('linux', {}, '/home/user')).toBe(join('/home/user', '.local', 'share', 'gpt-quota-manager'));
    expect(dataDirectory('win32', { LOCALAPPDATA: '/local' }, '/user')).toBe(join('/local', 'gpt-quota-manager'));
    expect(() => dataDirectory('win32', {}, '/user')).toThrow();
    expect(dataDirectory('linux', { GPT_QUOTA_HOME: '/private' })).toContain('private');
  });

  it.each(['../escape', '', 'a/b', 'space name', 'a'.repeat(49)])('rejects alias %s', name => expect(() => parseAlias(name)).toThrow());
  it('rejects profile traversal before touching filesystem', () => expect(() => profileDirectory('/data', '../escape')).toThrow());

  it('filters all inherited auth/provider/workload overrides', () => {
    for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'OPENAI_BASE_URL', 'CODEX_HOME', 'OPENAI_IDENTITY_TOKEN_FILE', 'SPIFFE_ENDPOINT_SOCKET', 'NODE_OPTIONS']) vi.stubEnv(key, 'sensitive');
    const env = codexEnvironment('/private/profile');
    expect(env.CODEX_HOME).toBe('/private/profile');
    expect(Object.values(env)).not.toContain('sensitive');
  });

  it('writes only keyring config and private workspace', async () => {
    const p = await temp(); const cwd = await prepareProfile(p);
    expect(cwd).toBe(join(p, 'workspace'));
    const config = await readFile(join(p, 'config.toml'), 'utf8');
    expect(config).toContain('cli_auth_credentials_store = "keyring"');
    expect(config).not.toContain('[model_providers.openai]');
    if (process.platform !== 'win32') expect((await stat(p)).mode & 0o777).toBe(0o700);
  });

  it.skipIf(process.platform === 'win32')('rejects symlinked private directories', async () => {
    const p = await temp(); await symlink(p, join(p, 'link'));
    await expect(privateDirectory(join(p, 'link'))).rejects.toMatchObject({ code: 'STORAGE' });
  });

  it('rejects concurrent operations and releases lock on failure', async () => {
    const p = await temp();
    await expect(withLock(p, async () => {
      await expect(withLock(p, async () => undefined)).rejects.toMatchObject({ code: 'LOCKED' });
      throw new Error('failure');
    })).rejects.toThrow('failure');
    await expect(withLock(p, async () => 'released')).resolves.toBe('released');
  });

  it.each([[401, 'AUTH'], [403, 'FORBIDDEN'], [429, 'RATE_LIMIT'], [500, 'UPSTREAM']])('classifies %s and discards secrets', (status, code) => {
    const error = upstreamError({ message: `HTTP ${status} secret-token` });
    expect(error.code).toBe(code); expect(error.message).not.toContain('secret-token');
  });
  it('distinguishes initial device-code rejection without guessing region or exposing upstream content', () => {
    const error = upstreamError({ code: -32603, message: 'failed to request device code: device code request failed with status 403 Forbidden secret-token' });
    expect(error.code).toBe('DEVICE_AUTH_FORBIDDEN');
    expect(error.message).toContain('trước bước xác minh tài khoản');
    expect(error.message).not.toMatch(/secret-token|unsupported_country_region_territory/);
    expect(upstreamError({ message: 'HTTP403 forbidden reading account' }).code).toBe('FORBIDDEN');
    expect(upstreamError({ message: 'device code request failed with status 429 Too Many Requests' }).code).toBe('RATE_LIMIT');
  });
  it('removes terminal control characters', () => expect(terminalText('\u001b[31mOK\u0007')).toBe('[31mOK'));

  it('uses fixed Windows shim commands without interpolating user data', () => {
    expect(codexCommand('server', 'win32').args).toEqual(['/d', '/s', '/c', 'codex app-server --listen stdio://']);
    expect(codexCommand('version', 'win32').args).toEqual(['/d', '/s', '/c', 'codex --version']);
    expect(codexCommand('server', 'darwin')).toEqual({ command: 'codex', args: ['app-server', '--listen', 'stdio://'] });
  });
});
