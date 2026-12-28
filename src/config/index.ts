import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { AppError } from '../utils/errors.js';

export const accountIdSchema = z.uuid();
export const aliasSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,47}$/);

export function parseAlias(value: string): string {
  const result = aliasSchema.safeParse(value);
  if (!result.success) throw new AppError('INVALID_INPUT');
  return result.data;
}

export function dataDirectory(platform = process.platform, env = process.env, home = homedir()): string {
  if (env.GPT_QUOTA_HOME) return resolve(env.GPT_QUOTA_HOME);
  if (platform === 'win32') {
    if (!env.LOCALAPPDATA) throw new AppError('STORAGE');
    return join(env.LOCALAPPDATA, 'gpt-quota-manager');
  }
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'gpt-quota-manager');
  return join(home, '.local', 'share', 'gpt-quota-manager');
}

export function profileDirectory(root: string, id: string): string {
  if (!accountIdSchema.safeParse(id).success) throw new AppError('INVALID_ACCOUNT');
  return join(root, 'profiles', id);
}
