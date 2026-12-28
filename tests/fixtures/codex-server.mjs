// Explicit offline protocol fixture. Never used by the production CLI.
import process from 'node:process';
import { createInterface } from 'node:readline';

const mode = process.argv[2] ?? 'ok';
const send = value => process.stdout.write(`${JSON.stringify(value)}\n`);
let quotaCalls = 0;
const reader = createInterface({ input: process.stdin });
reader.on('line', line => {
  const request = JSON.parse(line);
  const { id, method, params } = request;
  if (!id) return;
  if (mode === 'hang') return;
  if (mode === 'malformed') { process.stdout.write('not-json\n'); return; }
  if (mode === 'server-request') { send({ id: 'tool1', method: 'item/tool/call', params: {} }); return; }
  if (mode === 'exit') { process.exit(2); }
  if (mode.startsWith('error-')) {
    const code = Number(mode.slice(6));
    send({ id, error: { code: -32000, message: `HTTP ${code} secret-access-token refresh_token=do-not-log` } }); return;
  }
  if (method === 'initialize') { send({ id, result: { userAgent: 'fixture', codexHome: process.env.CODEX_HOME } }); return; }
  if (method === 'configRequirements/read') { send({ id, result: { requirements: mode === 'managed-hooks' ? { hooks: { SessionStart: [{ command: 'do-not-run' }] }, cliAuthCredentialsStore: null, chatgptBaseUrl: null, modelProvider: null } : null } }); return; }
  if (method === 'account/read') {
    send({ id, result: { account: mode === 'unauthenticated' ? null : { type: 'chatgpt', email: 'fixture@example.test', planType: 'plus' }, userId: 'fixture-user' } }); return;
  }
  if (method === 'account/login/start') {
    if (mode === 'device-start-forbidden') {
      if (params.type !== 'chatgptDeviceCode') process.exit(99);
      send({ id, error: { code: -32603, message: 'failed to request device code: device code request failed with status 403 Forbidden secret-access-token' } }); return;
    }
    // Completion deliberately precedes response to exercise notification buffering.
    send({ method: 'account/login/completed', params: { loginId: 'other', success: true, error: null } });
    send({ method: 'account/login/completed', params: { loginId: 'login1', success: mode !== 'login-failed', error: mode === 'login-failed' ? '401 secret-token' : null } });
    send({ id, result: params.type === 'chatgptDeviceCode' ? {
      type: 'chatgptDeviceCode', loginId: 'login1', verificationUrl: mode === 'bad-login-url' ? 'https://untrusted.example/device' : 'https://auth.openai.com/codex/device', userCode: 'TEST-1234',
    } : { type: 'chatgpt', loginId: 'login1', authUrl: mode === 'bad-login-url' ? 'https://untrusted.example/oauth' : 'https://auth.openai.com/authorize?state=fixture' } }); return;
  }
  if (method === 'account/rateLimits/read') {
    quotaCalls++;
    if (mode === 'after-error' && quotaCalls === 2) { send({ id, error: { message: 'HTTP 500 sensitive-details' } }); return; }
    if (mode === 'quota-unsupported') { send({ id, error: { code: -32601, message: 'unknown method' } }); return; }
    send({ id, result: { rateLimits: { limitId: 'codex', primary: { usedPercent: quotaCalls === 1 ? 25 : 26, windowDurationMins: 300, resetsAt: 1893456000 }, secondary: null } } }); return;
  }
  if (method === 'thread/start') {
    const isolated = params.isolatedDynamicTools === true && params.ephemeral === true &&
      params.dynamicTools.length === 0 && params.environments.length === 0 && params.modelProvider === 'openai' &&
      params.approvalPolicy === 'never' && params.sandbox === 'read-only' && params.baseInstructions && params.developerInstructions;
    if (!isolated) { send({ id, error: { code: -32602, message: 'invalid isolation' } }); return; }
    send({ id, result: { isolatedDynamicTools: mode === 'ignored-isolation' ? undefined : true,
      thread: { id: 'thread1', ephemeral: mode !== 'persistent' }, modelProvider: mode === 'other-provider' ? 'other' : 'openai',
      instructionSources: mode === 'inherited-instructions' ? ['/untrusted/AGENTS.md'] : [] } }); return;
  }
  if (method === 'turn/start') {
    if (['ignored-isolation', 'persistent', 'other-provider', 'inherited-instructions', 'managed-hooks'].includes(mode)) { process.exit(99); }
    send({ method: 'turn/completed', params: { threadId: 'other-thread', turn: { id: 'turn1', status: 'completed' } } });
    send({ method: 'item/completed', params: { threadId: 'thread1', turnId: 'turn1', item: { type: 'agentMessage', text: 'OK' } } });
    send({ method: 'turn/completed', params: { threadId: 'thread1', turn: { id: 'turn1', status: mode === 'rate-limit' ? 'failed' : 'completed',
      items: [], error: mode === 'rate-limit' ? { codexErrorInfo: 'usageLimitExceeded', message: 'secret-token' } : null } } });
    send({ id, result: { turn: { id: 'turn1', status: 'inProgress' } } }); return;
  }
  send({ id, result: {} });
});
