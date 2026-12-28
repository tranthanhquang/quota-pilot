import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { aliasSchema, accountIdSchema } from '../config/index.js';
import { AccountService } from '../core/accounts/service.js';
import type { ProviderFactory } from '../providers/provider.interface.js';
import type { Store, StoreChange } from '../storage/store.js';
import { AppError, safeError } from '../utils/errors.js';
import { publicWebOrigin, validWebToken } from './access.js';
import { Scheduler } from './scheduler.js';
import { defaultTimezone, localDateTimeToUtc, supportedTimezones, type SupportedTimezone } from './timezone.js';

interface Task {
  id: string;
  action: string;
  accountId: string | null;
  status: 'running' | 'awaiting_auth' | 'completed' | 'failed';
  instructions?: { url: string; userCode?: string };
  result?: unknown;
  error?: { code: string; message: string };
  finishedAt?: number;
}

class HttpError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); }
}
const invalid = () => new HttpError(400, 'INVALID_INPUT', 'Dữ liệu không hợp lệ. Vui lòng kiểm tra lại.');
const confirmedSchema = z.object({ confirmed: z.literal(true) }).strict();
const scheduleSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/), timezone: z.enum(supportedTimezones).default(defaultTimezone), recurrence: z.enum(['once', 'daily', 'weekly']).default('once'), confirmed: z.literal(true) }).strict();

function scheduleInstant(date: string, time: string, timezone: SupportedTimezone = defaultTimezone): string {
  try {
    const value = localDateTimeToUtc(date, time, timezone);
    if (Date.parse(value) <= Date.now()) throw new RangeError('Past schedule');
    return value;
  } catch { throw invalid(); }
}

async function body<T>(request: IncomingMessage, schema: z.ZodType<T>): Promise<T> {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw new HttpError(415, 'JSON_REQUIRED', 'Yêu cầu dữ liệu JSON.');
  let buffer = '';
  let bytes = 0;
  for await (const chunk of request) {
    bytes += Buffer.byteLength(chunk as Buffer);
    if (bytes > 4096) throw new HttpError(413, 'BODY_TOO_LARGE', 'Dữ liệu vượt quá giới hạn.');
    buffer += String(chunk);
  }
  try { return schema.parse(JSON.parse(buffer)); } catch { throw invalid(); }
}

export function createWebServer(options: { store: Store; root: string; factory: ProviderFactory; token: string; tokenExpiresAt?: number; assets?: URL; publicOrigin?: string }) {
  const { store, root, factory, token } = options;
  const service = new AccountService(store, root, factory);
  const scheduler = new Scheduler(store, service);
  const tasks = new Map<string, Task>();
  const pending = new Set<Promise<void>>();
  const assets = options.assets ?? new URL('./public/', import.meta.url);
  const publicOrigin = publicWebOrigin(options.publicOrigin);
  const requestWindows = new Map<string, { startedAt: number; count: number }>();
  const subscribers = new Set<ServerResponse>();
  const unsubscribe = store.subscribe((change: StoreChange) => {
    const payload = `event: store-change\ndata: ${JSON.stringify(change)}\n\n`;
    for (const subscriber of subscribers) {
      try { subscriber.write(payload); } catch { subscribers.delete(subscriber); }
    }
  });

  function task(action: string, accountId: string | null, work: (record: Task) => Promise<unknown>): Task {
    for (const [id, record] of tasks) if (record.finishedAt && Date.now() - record.finishedAt > 300_000) tasks.delete(id);
    if (accountId && ['status', 'test', 'logout', 'remove'].includes(action) && [...tasks.values()].some(record => !record.finishedAt && record.action === action && record.accountId === accountId)) throw new HttpError(409, 'DUPLICATE_OPERATION', 'Thao tác này đang được xử lý cho tài khoản đã chọn.');
    if ([...tasks.values()].filter(t => !t.finishedAt).length >= 8 || tasks.size >= 64) throw new HttpError(429, 'BUSY', 'Có nhiều tác vụ đang xử lý. Vui lòng chờ.');
    const record: Task = { id: randomUUID(), action, accountId, status: 'running' };
    tasks.set(record.id, record);
    const operation = Promise.resolve().then(() => work(record)).then(result => {
      record.result = result; record.status = 'completed';
    }).catch(error => {
      const safe = safeError(error);
      record.error = { code: safe.code, message: safe.message }; record.status = 'failed';
    }).finally(() => { delete record.instructions; record.finishedAt = Date.now(); pending.delete(operation); });
    pending.add(operation);
    return record;
  }

  function json(response: ServerResponse, status: number, value: unknown): void {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(value));
  }

  function enforceRateLimit(request: IncomingMessage): void {
    const now = Date.now(); const key = request.socket.remoteAddress ?? 'unknown';
    const current = requestWindows.get(key);
    if (!current || now - current.startedAt >= 60_000) requestWindows.set(key, { startedAt: now, count: 1 });
    else { current.count += 1; if (current.count > 120) throw new HttpError(429, 'RATE_LIMITED', 'Quá nhiều request. Vui lòng thử lại sau.'); }
    if (requestWindows.size > 1024) for (const [address, window] of requestWindows) if (now - window.startedAt >= 60_000) requestWindows.delete(address);
  }

  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    void handle(request, response).catch(error => {
      if (response.headersSent) { response.end(); return; }
      if (error instanceof HttpError) { if (error.code === 'RATE_LIMITED') response.setHeader('Retry-After', '60'); json(response, error.status, { error: { code: error.code, message: error.message } }); return; }
      const safe = safeError(error);
      const statuses: Partial<Record<AppError['code'], number>> = { INVALID_ACCOUNT: 404, INVALID_INPUT: 400, LOCKED: 409, CONFIRMATION: 400 };
      json(response, statuses[safe.code] ?? 500, { error: { code: safe.code, message: safe.message } });
    });
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.maxHeadersCount = 30;

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    enforceRateLimit(request);
    const port = (server.address() as { port: number } | null)?.port;
    const host = request.headers.host;
    const origin = publicOrigin && host === publicOrigin.host ? publicOrigin.origin
      : host && [`localhost:${port}`, `127.0.0.1:${port}`].includes(host) ? `http://${host}` : undefined;
    if (!origin) throw new HttpError(403, 'HOST_REJECTED', 'Tên miền truy cập không được cho phép.');
    if (request.headers.origin && request.headers.origin !== origin) throw new HttpError(403, 'ORIGIN_REJECTED', 'Nguồn truy cập không hợp lệ.');
    if (request.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'ORIGIN_REJECTED', 'Nguồn truy cập không hợp lệ.');
    const url = new URL(request.url ?? '/', origin);
    if (request.method === 'GET' && url.pathname === '/health') { json(response, 200, { ready: true }); return; }
    const files: Record<string, [string, string]> = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/styles.css': ['styles.css', 'text/css'], '/favicon.svg': ['favicon.svg', 'image/svg+xml'], '/logo.svg': ['logo.svg', 'image/svg+xml'], '/logo-dark.svg': ['logo-dark.svg', 'image/svg+xml'] };
    const asset = files[url.pathname];
    if (request.method === 'GET' && asset) {
      const data = await readFile(new URL(asset[0], assets));
      response.writeHead(200, { 'Content-Type': `${asset[1]}; charset=utf-8` }); response.end(data); return;
    }
    if (!url.pathname.startsWith('/api/')) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy trang.');
    if (!validWebToken(request.headers.authorization, token) || (options.tokenExpiresAt !== undefined && Date.now() >= options.tokenExpiresAt)) throw new HttpError(401, 'TOKEN_EXPIRED', 'Mã truy cập đã hết hạn. Hãy lấy mã mới và khởi động lại web.');
    if (url.search && !url.pathname.endsWith('/history')) throw invalid();
    if (request.method === 'GET' && url.pathname === '/api/accounts') {
      json(response, 200, { accounts: store.accounts().map(account => ({ ...account, quota: store.latest(account.id), quotaError: store.latestAutomaticQuotaError(account.id) })) }); return;
    }
    if (request.method === 'GET' && url.pathname === '/api/events') {
      response.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      response.write(': connected\n\n');
      subscribers.add(response);
      const keepAlive = setInterval(() => response.write(': keepalive\n\n'), 25_000);
      keepAlive.unref();
      const close = () => { clearInterval(keepAlive); subscribers.delete(response); };
      response.on('close', close);
      request.on('close', close);
      return;
    }
    const taskMatch = /^\/api\/tasks\/([a-f0-9-]+)$/.exec(url.pathname);
    if (request.method === 'GET' && taskMatch) {
      const record = tasks.get(taskMatch[1]!);
      if (!record || record.status === 'failed') {
        const account = store.completedLogin(taskMatch[1]!);
        if (account) { json(response, 200, { id: taskMatch[1], action: 'login', accountId: account.id, status: 'completed', result: account }); return; }
      }
      if (!record) throw new HttpError(404, 'TASK_NOT_FOUND', 'Tiến độ tác vụ không còn được lưu; chưa xác nhận được kết quả. Hãy tải lại trạng thái tài khoản.');
      json(response, 200, record); return;
    }
    if (request.method === 'POST' && url.pathname === '/api/login') {
      const input = await body(request, z.object({ alias: aliasSchema.optional(), account: accountIdSchema.optional() }).strict().refine(v => Boolean(v.alias) !== Boolean(v.account)));
      if ([...tasks.values()].some(t => t.action === 'login' && !t.finishedAt)) throw new HttpError(409, 'LOGIN_BUSY', 'Một phiên đăng nhập đang chờ hoàn tất. Hãy hoàn tất hoặc chờ phiên đó hết hạn.');
      if (input.account) store.account(input.account);
      const record = task('login', input.account ?? null, async progress => service.login({ ...input, deviceAuth: false, attemptId: progress.id }, (loginUrl, userCode) => {
        if (userCode) throw new AppError('PROTOCOL');
        progress.instructions = { url: loginUrl }; progress.status = 'awaiting_auth';
      }));
      // Device-code web dispatch retained, temporarily disabled at the user's request:
      // const record = task('login', input.account ?? null, async progress => service.login({ ...input, deviceAuth: true, attemptId: progress.id }, (loginUrl, userCode) => {
      //   if (!userCode) throw new AppError('PROTOCOL');
      //   progress.instructions = { url: loginUrl, userCode }; progress.status = 'awaiting_auth';
      // }));
      json(response, 202, { taskId: record.id }); return;
    }
    const match = /^\/api\/accounts\/([a-f0-9-]+)(?:\/(status|test|history|logout|schedules)(?:\/([a-f0-9-]+))?)?$/.exec(url.pathname);
    if (!match || !accountIdSchema.safeParse(match[1]).success) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy thao tác.');
    const id = match[1]!;
    const action = match[2];
    const scheduleId = match[3];
    store.account(id);
    if (request.method === 'GET' && action === 'history') {
      const limit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : 30;
      json(response, 200, { events: store.history(id, limit) }); return;
    }
    if (request.method === 'PATCH' && !action) {
      const input = await body(request, z.object({ alias: aliasSchema }).strict());
      json(response, 200, { account: await service.rename(id, input.alias) }); return;
    }
    if (request.method === 'POST' && action === 'status') {
      await body(request, z.object({}).strict());
      json(response, 202, { taskId: task('status', id, () => service.status(id)).id }); return;
    }
    if (request.method === 'POST' && action === 'test') {
      await body(request, confirmedSchema);
      json(response, 202, { taskId: task('test', id, () => service.test(id)).id }); return;
    }
    if (request.method === 'GET' && action === 'schedules' && !scheduleId) {
      json(response, 200, { schedules: store.schedules(id) }); return;
    }
    if (request.method === 'POST' && action === 'schedules' && !scheduleId) {
      const input = await body(request, scheduleSchema);
      json(response, 201, { schedule: store.createSchedule(id, scheduleInstant(input.date, input.time, input.timezone), input.recurrence, input.timezone) }); return;
    }
    if (request.method === 'DELETE' && action === 'schedules' && scheduleId) {
      store.removeSchedule(id, scheduleId); response.writeHead(204).end(); return;
    }
    if ((request.method === 'POST' && action === 'logout') || (request.method === 'DELETE' && !action)) {
      await body(request, confirmedSchema);
      json(response, 202, { taskId: task(action ?? 'remove', id, () => service.logout(id, true, !action)).id }); return;
    }
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Thao tác không được hỗ trợ.');
  }

  scheduler.start();
  return {
    server,
    async close(): Promise<void> {
      scheduler.stop();
      unsubscribe();
      for (const subscriber of subscribers) subscriber.end();
      subscribers.clear();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await Promise.allSettled(pending);
      tasks.clear();
    },
  };
}
