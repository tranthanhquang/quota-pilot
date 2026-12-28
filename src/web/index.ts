import { dataDirectory } from '../config/index.js';
import { privateDirectory } from '../security/local.js';
import { Store } from '../storage/store.js';
import { CodexProvider } from '../providers/codex/provider.js';
import { AppError, safeError } from '../utils/errors.js';
import { webAccessToken, webAccessTokenExpiresAt } from './access.js';
import { createWebServer } from './server.js';
import { startDockerBrowserCallback } from './browser-callback.js';

let store: Store | undefined;
let callback: Awaited<ReturnType<typeof startDockerBrowserCallback>> | undefined;
try {
  const root = dataDirectory();
  await privateDirectory(root);
  process.umask(0o077);
  const port = Number(process.env.GPT_QUOTA_WEB_PORT ?? 8787);
  const host = process.env.GPT_QUOTA_WEB_HOST ?? '127.0.0.1';
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !['127.0.0.1', '0.0.0.0'].includes(host)) throw new AppError('INVALID_INPUT');
  if (process.env.GPT_QUOTA_BROWSER_CALLBACK !== undefined) {
    if (process.env.GPT_QUOTA_BROWSER_CALLBACK !== '1') throw new AppError('INVALID_INPUT');
    callback = await startDockerBrowserCallback();
  }
  store = new Store(root);
  const app = createWebServer({ store, root, factory: CodexProvider.connect, token: await webAccessToken(root), tokenExpiresAt: await webAccessTokenExpiresAt(root), publicOrigin: process.env.GPT_QUOTA_WEB_ORIGIN });
  await new Promise<void>((resolve, reject) => { app.server.once('error', reject); app.server.listen(port, host, () => resolve()); });
  console.log(`GPT Quota Manager web: http://localhost:${port}. Lấy mã truy cập bằng gpt-quota web-token.`);
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    void app.close().then(async () => { store?.close(); await callback?.close(); }).catch(() => { process.exitCode = 1; });
  };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
} catch (error) {
  await callback?.close();
  store?.close();
  const safe = safeError(error);
  console.error(`${safe.code}: ${safe.message}`); process.exitCode = 1;
}
