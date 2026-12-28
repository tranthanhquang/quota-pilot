import { createServer, request as upstreamRequest, type Server } from 'node:http';

// Fixed loopback target; never log callback queries or interpret OAuth credentials/state.
export function createBrowserCallbackProxy(targetPort = 1457): Server {
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    if (!['127.0.0.1:1457', 'localhost:1457'].includes(request.headers.host ?? '')) { response.writeHead(403).end(); return; }
    if (request.method !== 'GET') { response.writeHead(405).end(); return; }
    const path = request.url ?? '';
    if (path.length > 16_384) { response.writeHead(414).end(); return; }
    if (!/^\/(auth\/callback|success)(\?|$)/.test(path)) { response.writeHead(404).end(); return; }
    const upstream = upstreamRequest({ hostname: '127.0.0.1', port: targetPort, path, method: 'GET', headers: { Host: `127.0.0.1:${targetPort}` } }, result => {
      response.writeHead(result.statusCode ?? 502, { ...result.headers, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
      result.on('error', () => response.destroy());
      result.pipe(response);
    });
    upstream.setTimeout(60_000, () => upstream.destroy());
    upstream.on('error', () => { if (!response.headersSent) response.writeHead(503).end('Không có phiên đăng nhập đang chờ.'); else response.destroy(); });
    response.on('close', () => upstream.destroy());
    upstream.end();
  });
  server.maxHeadersCount = 30;
  server.headersTimeout = 10_000;
  server.requestTimeout = 10_000;
  return server;
}

const close = (server: Server) => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });

export async function startDockerBrowserCallback(): Promise<{ close(): Promise<void> }> {
  // Reserve container-only1455 so Codex selects its registered1457 fallback; host1455 is untouched.
  const reservation = createServer((_request, response) => response.writeHead(409).end());
  const proxy = createBrowserCallbackProxy();
  const listen = (server: Server, port: number, host: string) => new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => { server.off('error', reject); resolve(); });
  });
  try {
    await listen(reservation, 1455, '127.0.0.1');
    await listen(proxy, 1456, '0.0.0.0');
  } catch (error) { await Promise.all([close(reservation), close(proxy)]); throw error; }
  return { close: async () => { await Promise.all([close(reservation), close(proxy)]); } };
}
