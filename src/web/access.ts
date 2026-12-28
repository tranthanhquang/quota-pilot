import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { chmod, link, lstat, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { privateDirectory } from '../security/local.js';
import { AppError } from '../utils/errors.js';

export const WEB_ACCESS_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export function publicWebOrigin(value: string | undefined): URL | undefined {
  if (value === undefined) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.origin === value) return url;
  } catch { /* Reject malformed deployment configuration below. */ }
  throw new AppError('INVALID_INPUT');
}

export async function webAccessToken(root: string, rotate = false): Promise<string> {
  await privateDirectory(root);
  const path = join(root, 'web-access-token');
  const temporary = join(root, `.web-access-${randomUUID()}`);
  try {
    await writeFile(temporary, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
    if (rotate) {
      try { await rename(temporary, path); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST' && (error as NodeJS.ErrnoException).code !== 'EPERM') throw error;
        await unlink(path);
        await rename(temporary, path);
      }
    } else {
      try { await link(temporary, path); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    }
  } finally { await unlink(temporary).catch(() => undefined); }
  let fileStat = await lstat(path);
  if (!fileStat.isFile() || fileStat.isSymbolicLink()) throw new AppError('STORAGE');
  if (Date.now() - fileStat.mtimeMs >= WEB_ACCESS_TOKEN_TTL_MS) {
    const latest = await lstat(path);
    if (Date.now() - latest.mtimeMs < WEB_ACCESS_TOKEN_TTL_MS) fileStat = latest;
    else {
    const rotated = join(root, `.web-access-rotate-${randomUUID()}`);
    await writeFile(rotated, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
    await rename(rotated, path);
    fileStat = await lstat(path);
    }
  }
  if (process.platform !== 'win32') await chmod(path, 0o600);
  const token = (await readFile(path, 'utf8')).trim();
  if (!/^[a-f0-9]{64}$/.test(token)) throw new AppError('STORAGE');
  return token;
}

export async function webAccessTokenExpiresAt(root: string): Promise<number> {
  const fileStat = await stat(join(root, 'web-access-token'));
  if (!fileStat.isFile()) throw new AppError('STORAGE');
  return fileStat.mtimeMs + WEB_ACCESS_TOKEN_TTL_MS;
}

export function validWebToken(header: string | undefined, token: string): boolean {
  const candidate = header?.startsWith('Bearer ') ? header.slice(7) : '';
  const actual = Buffer.from(candidate);
  const expected = Buffer.from(token);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
