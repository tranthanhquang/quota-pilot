import { chmod, lstat, mkdir, open, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AppError } from '../utils/errors.js';

export async function privateDirectory(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new AppError('STORAGE');
  if (process.platform !== 'win32') await chmod(path, 0o700);
}

export async function withLock<T>(profile: string, operation: () => Promise<T>): Promise<T> {
  await privateDirectory(profile);
  const path = join(profile, '.operation.lock');
  const file = await open(path, 'wx', 0o600).catch((error: NodeJS.ErrnoException) => {
    throw new AppError(error.code === 'EEXIST' ? 'LOCKED' : 'STORAGE');
  });
  try {
    await file.writeFile(JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }));
    return await operation();
  } finally {
    await file.close();
    await unlink(path);
  }
}

// This is an allowlist: inherited provider tokens, identities and endpoints never reach Codex.
export function codexEnvironment(profile: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  const allowed = ['PATH', 'Path', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_RUNTIME_DIR', 'DISPLAY', 'WAYLAND_DISPLAY', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'CODEX_CA_CERTIFICATE'];
  for (const key of allowed) if (process.env[key]) env[key] = process.env[key];
  env.CODEX_HOME = profile;
  return env;
}

export const privateCodexConfig = `cli_auth_credentials_store = "keyring"
forced_login_method = "chatgpt"
model_provider = "openai"
web_search = "disabled"
[analytics]
enabled = false
`;

export async function prepareProfile(profile: string): Promise<string> {
  await privateDirectory(profile);
  const workspace = join(profile, 'workspace');
  await privateDirectory(workspace);
  const config = join(profile, 'config.toml');
  try {
    const stat = await lstat(config);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new AppError('STORAGE');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await writeFile(config, privateCodexConfig, { mode: 0o600 });
  if (process.platform !== 'win32') await chmod(config, 0o600);
  return workspace;
}
