// Browser verification only: synthetic profiles in a disposable root, never imported by production.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import process from 'node:process';
import console from 'node:console';
import { Store } from '../../dist/storage/store.js';
import { createWebServer } from '../../dist/web/server.js';
import { normalizeQuota } from '../../dist/core/quota/quota.js';

const root = await mkdtemp(join(tmpdir(), 'gpt-quota-browser-test-'));
const store = new Store(root);
for (const [alias, email, plan, used, week] of [['healthy', 'healthy@example.test', 'plus', 14, 12], ['warning', 'warning@example.test', 'pro', 40, 46], ['exhausted', 'exhausted@example.test', 'pro', 100, 100]]) {
  const account = store.create(alias);
  store.authenticated(account.id, { providerUserId: alias, email, plan });
  if (used !== null) store.snapshot(account.id, normalizeQuota({ rateLimits: { primary: { usedPercent: used, windowDurationMins: 300, resetsAt: Math.floor(Date.now()/1000) + 10920 }, secondary: { usedPercent: week, windowDurationMins: 10080, resetsAt: Math.floor(Date.now()/1000) + 259200 } } }));
  else store.setAuth(account.id, 'expired');
}
const app = createWebServer({ store, root, token: '1'.repeat(64), factory: async profile => {
  const id = basename(profile); let count = 0;
  const identity = () => { const account = store.account(id); return { providerUserId: account.providerUserId ?? account.alias, email: account.email ?? `${account.alias}@example.test`, plan: account.plan ?? 'plus' }; };
  return {
    identity: async () => identity(),
    login: async onUrl => { onUrl('https://auth.openai.com/codex/device', 'TEST-8791'); await delay(12000); return identity(); },
    quota: async () => normalizeQuota({ rateLimits: { primary: { usedPercent: 30 + count++, windowDurationMins: 300, resetsAt: Math.floor(Date.now()/1000) + 10000 }, secondary: { usedPercent: 16, windowDurationMins: 10080, resetsAt: Math.floor(Date.now()/1000) + 259200 } } }),
    test: async () => { await delay(500); return 'OK (synthetic browser test)'; },
    logout: async () => undefined, close: async () => undefined,
  };
} });
app.server.listen(8791, '127.0.0.1', () => console.log('Synthetic browser verification server http://127.0.0.1:8791; test-only key is 64 digits of 1.'));
let stopping = false;
const stop = async () => { if(stopping) return; stopping = true; await app.close(); store.close(); await rm(root,{recursive:true,force:true}); };
process.on('SIGINT', () => void stop()); process.on('SIGTERM', () => void stop());
