import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { EventEmitter } from 'node:events';
import { AppError, upstreamError } from '../../utils/errors.js';

interface Notification { method: string; params: unknown }
interface Pending { resolve: (value: unknown) => void; reject: (error: AppError) => void; timer: NodeJS.Timeout }

export class RpcClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, Pending>();
  private readonly events = new EventEmitter();
  private notifications: Notification[] = [];
  private sequence = 0;
  private failure: AppError | null = null;
  private termination: Promise<void> | undefined;
  private readonly reader;
  private readonly onSignal = () => this.fail(new AppError('TIMEOUT'));

  constructor(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, private readonly timeoutMs = 30_000) {
    this.child = spawn(command, args, { cwd, env, stdio: 'pipe', shell: false, windowsHide: true });
    this.reader = createInterface({ input: this.child.stdout, crlfDelay: Infinity });
    this.reader.on('line', line => this.receive(line));
    let buffered = 0;
    this.child.stdout.on('data', (chunk: Buffer) => {
      const lastNewline = chunk.lastIndexOf(10);
      buffered = lastNewline < 0 ? buffered + chunk.length : chunk.length - lastNewline - 1;
      if (buffered > 4 * 1024 * 1024) this.fail(new AppError('PROTOCOL'));
    });
    this.child.stderr.resume();
    this.child.stdin.on('error', () => this.fail(new AppError('PROTOCOL')));
    this.child.on('error', () => this.fail(new AppError('CODEX_MISSING')));
    this.child.on('exit', () => this.fail(new AppError('PROTOCOL')));
    process.on('SIGINT', this.onSignal);
    process.on('SIGTERM', this.onSignal);
  }

  private receive(line: string): void {
    if (this.failure) return;
    if (line.length > 4 * 1024 * 1024) { this.fail(new AppError('PROTOCOL')); return; }
    let value: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(line);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
      value = parsed as Record<string, unknown>;
    } catch { this.fail(new AppError('PROTOCOL')); return; }
    if ('id' in value && 'method' in value) {
      // No application tool or approval request is ever executable.
      this.fail(new AppError('UNSUPPORTED'));
      return;
    }
    if (typeof value.id === 'number') {
      const pending = this.pending.get(value.id);
      if (!pending) return;
      clearTimeout(pending.timer); this.pending.delete(value.id);
      if ('error' in value) pending.reject(upstreamError(value.error));
      else if ('result' in value) pending.resolve(value.result);
      else pending.reject(new AppError('PROTOCOL'));
      return;
    }
    if (typeof value.method === 'string' && ['account/login/completed', 'turn/completed', 'item/completed'].includes(value.method)) {
      const event = { method: value.method, params: value.params };
      this.notifications.push(event);
      if (this.notifications.length > 256) { this.fail(new AppError('PROTOCOL')); return; }
      this.events.emit('notification');
    }
  }

  private send(value: unknown): void {
    if (this.failure) throw this.failure;
    this.child.stdin.write(`${JSON.stringify(value)}\n`);
  }

  notify(method: string, params: unknown = {}): void { this.send({ method, params }); }

  takeNotifications(method: string): unknown[] {
    const selected = this.notifications.filter(n => n.method === method).map(n => n.params);
    this.notifications = this.notifications.filter(n => n.method !== method);
    return selected;
  }

  async request(method: string, params: unknown = {}, timeoutMs = this.timeoutMs): Promise<unknown> {
    if (this.failure) throw this.failure;
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail(new AppError('TIMEOUT')), timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try { this.send({ id, method, params }); }
      catch (error) { clearTimeout(timer); this.pending.delete(id); reject(error); }
    });
  }

  async waitFor(method: string, predicate: (value: unknown) => boolean, timeoutMs = this.timeoutMs): Promise<unknown> {
    if (this.failure) throw this.failure;
    return new Promise((resolve, reject) => {
      const finish = (error?: AppError, value?: unknown) => {
        clearTimeout(timer);
        this.events.off('notification', check);
        this.events.off('failure', onFailure);
        if (error) reject(error); else resolve(value);
      };
      const check = () => {
        const index = this.notifications.findIndex(n => n.method === method && predicate(n.params));
        if (index >= 0) { const event = this.notifications.splice(index, 1)[0]; finish(undefined, event?.params); }
      };
      const onFailure = (error: AppError) => finish(error);
      const timer = setTimeout(() => this.fail(new AppError('TIMEOUT')), timeoutMs);
      this.events.on('notification', check);
      this.events.on('failure', onFailure);
      check();
    });
  }

  private fail(error: AppError): void {
    if (this.failure) return;
    this.failure = error;
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
    this.events.emit('failure', error);
    if (process.platform === 'win32' && this.child.pid) {
      this.termination = new Promise(resolve => {
        execFile('taskkill.exe', ['/pid', String(this.child.pid), '/t', '/f'], { windowsHide: true, timeout: 2000 }, () => {
          this.child.kill(); resolve();
        });
      });
    } else { this.child.kill(); }
  }

  async close(): Promise<void> {
    this.fail(new AppError('PROTOCOL'));
    await this.termination;
    process.off('SIGINT', this.onSignal); process.off('SIGTERM', this.onSignal);
    this.reader.close();
    if (this.child.exitCode !== null || this.child.signalCode !== null) return;
    await new Promise<void>(resolve => {
      const timer = setTimeout(() => { this.child.kill('SIGKILL'); resolve(); }, 1000);
      this.child.once('close', () => { clearTimeout(timer); resolve(); });
    });
  }
}
