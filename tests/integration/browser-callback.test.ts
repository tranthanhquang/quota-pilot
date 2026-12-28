import { createServer, request, type Server } from 'node:http';
import { afterEach, expect, it } from 'vitest';
import { createBrowserCallbackProxy } from '../../src/web/browser-callback.js';

const servers: Server[] = [];
afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }))); });
const listen = async (server: Server) => {
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as { port: number }).port;
};
const call = (port: number, path: string, method = 'GET', headers: Record<string, string> = {}) => new Promise<{ status: number; text: string; headers: Record<string, unknown> }>((resolve, reject) => {
  const client = request({ hostname: '127.0.0.1', port, path, method, headers: { Host: '127.0.0.1:1457', ...headers } }, response => {
    let text = ''; response.on('data', chunk => { text += String(chunk); });
    response.on('end', () => resolve({ status: response.statusCode!, text, headers: response.headers }));
  });
  client.on('error', reject); client.end();
});

it('forwards only fixed callback/success paths and delegates state validation without forwarding credentials', async () => {
  const seen: string[] = [];
  const target = await listen(createServer((request, response) => {
    seen.push(request.url!);
    expect(request.headers.authorization).toBeUndefined(); expect(request.headers.cookie).toBeUndefined();
    response.setHeader('Cache-Control', 'public');
    response.writeHead(request.url?.includes('state=wrong') ? 400 : 200).end('callback result');
  }));
  const port = await listen(createBrowserCallbackProxy(target));
  const result = await call(port, '/auth/callback?code=fixture-code&state=fixture', 'GET', { Authorization: 'Bearer do-not-forward', Cookie: 'do-not-forward' });
  expect(result.status).toBe(200); expect(result.text).toBe('callback result');
  expect(result.headers['cache-control']).toBe('no-store'); expect(result.headers['referrer-policy']).toBe('no-referrer');
  expect((await call(port, '/auth/callback?state=wrong')).status).toBe(400);
  expect((await call(port, '/success')).status).toBe(200);
  expect(seen).toEqual(['/auth/callback?code=fixture-code&state=fixture', '/auth/callback?state=wrong', '/success']);
});

it('rejects untrusted Host, POST, cancellation, arbitrary/absolute paths and oversized input before upstream access', async () => {
  let calls = 0;
  const target = await listen(createServer((_request, response) => { calls++; response.end(); }));
  const port = await listen(createBrowserCallbackProxy(target));
  expect((await call(port, '/auth/callback', 'GET', { Host: 'untrusted.example' })).status).toBe(403);
  expect((await call(port, '/auth/callback', 'POST')).status).toBe(405);
  for (const path of ['/cancel', '/auth/callback/other', '/', 'http://untrusted.example/auth/callback']) expect((await call(port, path)).status).toBe(404);
  expect([414, 431]).toContain((await call(port, '/auth/callback?state=' + 'x'.repeat(17_000))).status);
  expect(calls).toBe(0);
});

it('returns a safe transient failure when no Codex login listener exists', async () => {
  const targetServer = createServer(); const target = await listen(targetServer);
  await new Promise<void>(resolve => targetServer.close(() => resolve()));
  const port = await listen(createBrowserCallbackProxy(target));
  const result = await call(port, '/auth/callback?code=do-not-echo&state=private');
  expect(result.status).toBe(503); expect(result.text).not.toMatch(/do-not-echo|private|ECONNREFUSED/);
});
