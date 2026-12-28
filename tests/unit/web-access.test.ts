import { mkdtemp, readFile, rm, stat, symlink, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, expect, it } from 'vitest';
import { publicWebOrigin, validWebToken, webAccessToken, WEB_ACCESS_TOKEN_TTL_MS } from '../../src/web/access.js';

const roots: string[] = [];
afterEach(async () => { for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true }); });
const temp = async () => { const root = await mkdtemp(join(tmpdir(), 'gpt-quota-web-key-')); roots.push(root); return root; };

it('keeps public access opt-in and accepts only a canonical HTTPS origin', () => {
  expect(publicWebOrigin(undefined)).toBeUndefined();
  expect(publicWebOrigin('https://quota.example.com')?.host).toBe('quota.example.com');
  expect(publicWebOrigin('https://quota.example.com:8443')?.origin).toBe('https://quota.example.com:8443');
});

it.each(['', '*', 'http://quota.example.com', 'https://user:password@quota.example.com', 'https://quota.example.com/', 'https://quota.example.com/path', 'https://quota.example.com?x=1', 'https://quota.example.com#fragment', 'https://quota.example.com:443', 'https://QUOTA.example.com', 'https://quota.example.com\\evil'])('rejects unsafe or noncanonical public origin %s', value => {
  expect(() => publicWebOrigin(value)).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
});

it('creates a private persistent access key without using the database', async () => {
  const root = await temp(); const token = await webAccessToken(root);
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  expect(await webAccessToken(root)).toBe(token);
  expect(await readFile(join(root, 'web-access-token'), 'utf8')).toBe(token);
  if (process.platform !== 'win32') expect((await stat(join(root, 'web-access-token'))).mode & 0o777).toBe(0o600);
});

it('publishes one complete key across concurrent server/CLI startup', async () => {
  const root = await temp();
  const tokens = await Promise.all(Array.from({ length: 8 }, () => webAccessToken(root)));
  expect(new Set(tokens).size).toBe(1); expect(tokens[0]).toMatch(/^[a-f0-9]{64}$/);
});

it('rotates an access key after the 24-hour TTL', async () => {
  const root = await temp(); const first = await webAccessToken(root); const old = new Date(Date.now() - WEB_ACCESS_TOKEN_TTL_MS - 1000);
  await utimes(join(root, 'web-access-token'), old, old);
  expect(await webAccessToken(root)).not.toBe(first);
});

it('rotates an access key immediately when requested', async () => {
  const root = await temp(); const first = await webAccessToken(root);
  expect(await webAccessToken(root, true)).not.toBe(first);
});

it.each([undefined, '', 'Bearer wrong', `Bearer ${'é'.repeat(64)}`, `Basic ${'a'.repeat(64)}`])('rejects invalid header safely', header => {
  expect(validWebToken(header, 'a'.repeat(64))).toBe(false);
});
it('accepts only exact Bearer access key', () => expect(validWebToken(`Bearer ${'a'.repeat(64)}`, 'a'.repeat(64))).toBe(true));

it.skipIf(process.platform === 'win32')('does not follow an access-token symlink', async () => {
  const root = await temp(); await symlink(join(root, 'outside'), join(root, 'web-access-token'));
  await expect(webAccessToken(root)).rejects.toMatchObject({ code: 'STORAGE' });
});
