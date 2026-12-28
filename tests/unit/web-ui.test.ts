import { readFile } from 'node:fs/promises';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let window: Window;
let document: Window['document'];
let calls: { path: string; method: string; body?: Record<string, unknown> }[];
let loginDone: boolean;
let quotaLoaded: boolean;
const fixtures = [
  { id: '00000000-0000-4000-8000-000000000001', alias: 'personal', email: 'personal@example.test', authStatus: 'authenticated', plan: 'plus', quota: { fiveHour: { usedPercent: 25, remainingPercent: 75, resetsAt: '2030-01-01T00:00:00Z' }, weekly: null }, lastChecked: null },
  { id: '00000000-0000-4000-8000-000000000002', alias: 'sandbox', email: '<img src=x onerror=alert(1)>', authStatus: 'expired', plan: null, quota: null, lastChecked: null },
];
const connected = { ...fixtures[0]!, id: '00000000-0000-4000-8000-000000000003', alias: 'new-profile', quota: null };
const query = (selector: string) => document.querySelector(selector)!;
const click = (selector: string) => (query(selector) as unknown as HTMLButtonElement).click();
const flush = () => new Promise(resolve => setTimeout(resolve, 20));
const submit = (selector: string) => (query(selector) as unknown as HTMLFormElement).requestSubmit();

beforeEach(async () => {
  calls = []; loginDone = false; quotaLoaded = false;
  window = new Window({ url: 'http://localhost:8787', settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true } });
  document = window.document;
  document.write(await readFile(new URL('../../web/index.html', import.meta.url), 'utf8'));
  window.fetch = vi.fn(async (path: string, options: { method?: string; body?: string }) => {
    const method = options.method ?? 'GET'; const body = options.body ? JSON.parse(options.body) as Record<string, unknown> : undefined;
    calls.push({ path, method, body });
    let value: unknown = {};
    if (path === '/api/accounts') value = { accounts: structuredClone([...fixtures, ...(loginDone ? [{ ...connected, quota: quotaLoaded ? fixtures[0]!.quota : null }] : [])]) };
    else if (path.endsWith('/history?limit=30')) value = { events: [{ kind: 'auth_error', createdAt: '2030-01-01T00:00:00Z', data: { code: 'AUTH' } }] };
    else if (path === '/api/login') value = { taskId: 'login-task' };
    else if (path === '/api/tasks/login-task') value = loginDone ? { status: 'completed', result: connected } : { status: 'awaiting_auth', instructions: { url: 'https://auth.openai.com/oauth/authorize?state=fixture&redirect_uri=http%3A%2F%2F127.0.0.1%3A1457%2Fauth%2Fcallback' } };
    else if (path === `/api/accounts/${connected.id}/status` && method === 'POST') value = { taskId: 'quota-task' };
    else if (path === '/api/tasks/quota-task') { quotaLoaded = true; value = { status: 'completed', result: fixtures[0]!.quota }; }
    else if (path.endsWith('/schedules') && method === 'GET') value = { schedules: [] };
    else if (path.endsWith('/schedules') && method === 'POST') value = { schedule: { id: 'schedule-1', runAt: '2030-01-01T03:00:00.000Z', timezone: body?.timezone, recurrence: body?.recurrence, enabled: true } };
    else if (path.includes('/schedules/') && method === 'DELETE') value = {};
    else if (method === 'POST' || method === 'DELETE') value = { taskId: 'operation' };
    else if (path === '/api/tasks/operation') value = { status: 'completed', result: { status: 'completed', response: 'OK', before: { fiveHour: { usedPercent: 25 }, weekly: null }, after: { fiveHour: { usedPercent: 26 }, weekly: null }, comparison: { fiveHour: { usedDelta: 1 }, weekly: { usedDelta: null } } } };
    return { ok: true, status: 200, json: async () => value };
  }) as unknown as Window['fetch'];
  window.eval(await readFile(new URL('../../web/app.js', import.meta.url), 'utf8'));
});
afterEach(async () => { await window.happyDOM.close(); });

async function unlock() {
  (query('#access-key') as unknown as HTMLInputElement).value = '1'.repeat(64);
  // Supply a real submitter, just as a browser does for the unlock button.
  (query('#access-form') as unknown as HTMLFormElement).requestSubmit(query('#access-form button') as unknown as HTMLButtonElement);
  await flush();
}

describe('dashboard DOM behavior (not a real browser rendering test)', () => {
  it('starts locked with no API calls and unlock reads cached metadata only', async () => {
    expect(query('#workspace').hasAttribute('hidden')).toBe(true); expect(calls).toEqual([]);
    await unlock();
    expect(query('#workspace').hasAttribute('hidden')).toBe(false);
    expect(document.querySelectorAll('.account-card')).toHaveLength(2);
    expect(calls.map(c => c.path)).toEqual(['/api/accounts', '/api/events']);
    expect(window.localStorage.length).toBe(0); expect(window.sessionStorage.length).toBe(0);
    expect((query('#access-key') as unknown as HTMLInputElement).value).toBe('');
  });

  it('keeps the access screen English by default', () => {
    expect(query('#access-eyebrow').textContent).toBe('YOUR WORKSPACE');
    expect(query('#access-title').textContent).toBe('Welcome back.');
    expect(query('#access-submit-label').textContent).toBe('Open workspace');
  });

  it('shows an inline alert when the automatic quota check fails', async () => {
    await unlock();
    const original = window.fetch;
    window.fetch = vi.fn(async (path: string, options: { method?: string; body?: string }) => {
      if (path === `/api/accounts/${fixtures[0]!.id}/status`) return { ok: true, status: 202, json: async () => ({ taskId: 'auto-quota-task' }) };
      if (path === '/api/tasks/auto-quota-task') return { ok: true, status: 200, json: async () => ({ status: 'failed', error: { message: 'fixture quota unavailable' } }) };
      return original(path, options);
    }) as unknown as Window['fetch'];
    await (window as unknown as { runAutomaticQuotaChecks: () => Promise<void> }).runAutomaticQuotaChecks();
    const alert = query(`[data-id="${fixtures[0]!.id}"] .card-alert`) as unknown as HTMLElement;
    expect(alert.hidden).toBe(false);
    expect(alert.textContent).toContain('Automatic quota check failed');
    expect(alert.textContent).toContain('fixture quota unavailable');
  });

  it('resets the automatic quota timer after a manual quota response', async () => {
    await unlock();
    const timer = vi.spyOn(window, 'setTimeout');
    click(`[data-id="${fixtures[0]!.id}"] [data-action="status"]`);
    await flush();
    expect(timer.mock.calls.some(([, delay]) => delay === 60_000)).toBe(true);
    timer.mockRestore();
  });

  it('keeps personal workspace informational and opens preferences from the ellipsis menu', async () => {
    await unlock();
    expect(query('.sidebar-workspace').tagName).toBe('DIV');
    click('#sidebar-menu');
    expect(query('#sidebar-options').hasAttribute('hidden')).toBe(false);
    click('#sidebar-logout');
    expect((query('#confirm-dialog') as unknown as HTMLDialogElement).open).toBe(true);
    expect(query('#confirm-submit').classList.contains('danger-button')).toBe(true);
  });

  it('switches workspace language and theme from the preferences menu', async () => {
    await unlock(); click('#workspace-menu');
    expect(query('#workspace-options').hasAttribute('hidden')).toBe(false);
    click('[data-language="en"]');
    expect(query('#overview-title').textContent).toBe('Your accounts.'); expect(query('#sidebar-logout').textContent).toBe('Sign out'); expect(query('.sidebar-workspace strong').textContent).toBe('Personal workspace');
    click('#workspace-menu'); click('[data-theme="dark"]');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('quotaPilotLanguage')).toBe('en');
    expect(window.localStorage.getItem('quotaPilotTheme')).toBe('dark');
  });

  it('renders untrusted account text safely and missing quota as N/A', async () => {
    await unlock();
    expect(document.querySelectorAll('.account-email')[1]?.textContent).toBe(fixtures[1]!.email);
    expect(document.querySelector('.account-card img')).toBeNull();
    expect(document.querySelectorAll('.quota-label strong')[1]?.textContent).toBe('N/A');
    expect(document.querySelectorAll('progress')[1]?.getAttribute('aria-valuetext')).toBe('No data');
  });

  it.each([100, 99, 81, 80, 79, 15, 14, 1, 0])('shows %s percent remaining consistently in both quota bars and labels', async remaining => {
    const original = window.fetch;
    window.fetch = vi.fn(async (path: string, options: { method?: string; body?: string }) => {
      if (path === '/api/accounts') {
        const quota = { usedPercent: 100 - remaining, remainingPercent: remaining, resetsAt: '2030-01-01T00:00:00Z' };
        return { ok: true, status: 200, json: async () => ({ accounts: [{ ...fixtures[0], quota: { fiveHour: quota, weekly: quota } }] }) };
      }
      return original(path, options);
    }) as unknown as Window['fetch'];
    await unlock();
    for (const key of ['fiveHour', 'weekly']) {
      const row = query(`[data-window="${key}"]`);
      const bar = row.querySelector('progress')!;
      expect((bar as unknown as HTMLProgressElement).value).toBe(remaining);
      expect(row.querySelector('strong')?.textContent).toBe(`${remaining}% remaining`);
      expect(bar.getAttribute('aria-valuetext')).toBe(`${remaining}% remaining`);
      expect(bar.getAttribute('aria-label')).toContain('remaining');
      expect(bar.classList.contains('high')).toBe(remaining <= 80);
      expect(bar.classList.contains('full-quota')).toBe(remaining <= 14);
      expect(row.classList.contains('quota-danger')).toBe(remaining <= 14);
      expect(row.classList.contains('quota-warning')).toBe(remaining >= 15 && remaining <= 80);
      expect(row.classList.contains('quota-good')).toBe(remaining >= 81);
      expect(row.querySelector('.remaining')?.textContent).toBe(`Used ${100 - remaining}%`);
    }
  });

  it('filters and searches locally without provider requests', async () => {
    await unlock(); click('[data-filter="attention"]');
    expect(document.querySelectorAll('.account-card')).toHaveLength(1);
    expect(query('.account-identity h3').textContent).toBe('sandbox');
    const search = query('#search') as unknown as HTMLInputElement; search.value = 'missing'; search.dispatchEvent(new window.Event('input') as unknown as Event);
    expect(document.querySelectorAll('.account-card')).toHaveLength(0);
    expect(query('#empty-title').textContent).toBe('No accounts found.');
    expect(calls).toHaveLength(2);
  });

  it('never sends test request before confirmation, then uses exact selected account once', async () => {
    await unlock(); click('.account-card [data-action="test"]');
    expect((query('#confirm-dialog') as unknown as HTMLDialogElement).open).toBe(true);
    expect(calls.filter(c => c.path.endsWith('/test'))).toHaveLength(0);
    submit('#confirm-form'); await flush();
    expect(calls.filter(c => c.path.endsWith('/test'))).toEqual([{ path: `/api/accounts/${fixtures[0]!.id}/test`, method: 'POST', body: { confirmed: true } }]);
    expect((query('#details-dialog') as unknown as HTMLDialogElement).open).toBe(true);
    expect(query('#details-content').textContent).toContain('+1 percentage points');
  });

  it('disables remote quota/test buttons for an unauthenticated profile', async () => {
    await unlock();
    const card = document.querySelectorAll('.account-card')[1]!;
    expect((card.querySelector('[data-action="test"]') as unknown as HTMLButtonElement).disabled).toBe(true);
    expect((card.querySelector('[data-action="status"]') as unknown as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows a fresh browser login link without device prompts or persistent browser storage', async () => {
    await unlock(); click('#add-account');
    (query('#account-alias') as unknown as HTMLInputElement).value = 'new-profile'; submit('#account-form'); await flush();
    expect(document.querySelector('#device-code')).toBeNull();
    expect(query('#device-url').getAttribute('href')).toContain('https://auth.openai.com/oauth/authorize?state=fixture');
    expect(query('#device-instructions').textContent).not.toContain('Nhập mã bên dưới');
    expect(query('#device-url').getAttribute('rel')).toContain('noopener');
    expect(window.localStorage.length).toBe(0); expect(window.sessionStorage.length).toBe(0);
    loginDone = true;
  });

  it('ends a rejected login with no spinner, stale device link/code or automatic retry', async () => {
    await unlock();
    const original = window.fetch;
    window.fetch = vi.fn(async (path: string, options: { method?: string; body?: string }) => {
      if (path === '/api/tasks/login-task') return { ok: true, status: 200, json: async () => ({ status: 'failed', error: { code: 'DEVICE_AUTH_FORBIDDEN', message: 'OpenAI từ chối tạo mã thiết bị (403).' } }) };
      return original(path, options);
    }) as unknown as Window['fetch'];
    click('#add-account');
    (query('#account-alias') as unknown as HTMLInputElement).value = 'blocked'; submit('#account-form'); await flush();
    expect(query('#device-status').textContent).toBe('Sign-in failed');
    expect(query('#device-error').textContent).toContain('OpenAI từ chối');
    expect(query('.device-status .spinner').hasAttribute('hidden')).toBe(true);
    expect(query('.device-status').getAttribute('aria-busy')).toBe('false');
    expect(query('#device-instructions').hasAttribute('hidden')).toBe(true);
    expect(query('#device-url').hasAttribute('href')).toBe(false);
    expect(document.querySelector('#device-code')).toBeNull();
    expect(calls.filter(c => c.path === '/api/login')).toHaveLength(1);
    expect(calls.some(c => c.path.endsWith('/test'))).toBe(false);
    (query('#account-dialog') as unknown as HTMLDialogElement).close(); click('#add-account');
    expect(query('.device-status .spinner').hasAttribute('hidden')).toBe(false);
    expect(query('#device-error').textContent).toBe('');
  });

  it('completes login then reads quota exactly once without sending a model test', async () => {
    await unlock(); loginDone = true; click('#add-account');
    (query('#account-alias') as unknown as HTMLInputElement).value = 'new-profile'; submit('#account-form'); await flush();
    expect((query('#account-dialog') as unknown as HTMLDialogElement).open).toBe(false);
    expect(calls.filter(c => c.path === `/api/accounts/${connected.id}/status`)).toEqual([{ path: `/api/accounts/${connected.id}/status`, method: 'POST', body: {} }]);
    expect(calls.some(c => c.path.endsWith('/test'))).toBe(false);
    expect(query(`[data-id="${connected.id}"] .quota-value`).textContent).toBe('75%');
    expect(query('#device-status').textContent).not.toBe('Sign-in failed');
  });

  it('opens the three-dot schedule form with one-time as the default and sends the selected account', async () => {
    await unlock();
    click('.account-menu summary'); click('.account-menu [data-action="schedule"]');
    expect((query('#schedule-dialog') as unknown as HTMLDialogElement).open).toBe(true);
    expect((query('input[name="schedule-recurrence"][value="once"]') as unknown as HTMLInputElement).checked).toBe(true);
    expect((query('#schedule-timezone') as unknown as HTMLSelectElement).value).toBe('Asia/Ho_Chi_Minh');
    (query('#schedule-date') as unknown as HTMLInputElement).value = '2099-01-02';
    (query('#schedule-time') as unknown as HTMLInputElement).value = '10:30';
    submit('#schedule-form'); await flush();
    expect(calls.find(call => call.path.endsWith('/schedules') && call.method === 'POST')).toEqual({ path: `/api/accounts/${fixtures[0]!.id}/schedules`, method: 'POST', body: { date: '2099-01-02', time: '10:30', timezone: 'Asia/Ho_Chi_Minh', recurrence: 'once', confirmed: true } });
  });

  it('switches the compact recurrence cards to weekday mode and derives the weekday from the date', async () => {
    await unlock(); click('.account-menu summary'); click('.account-menu [data-action="schedule"]');
    (query('#schedule-date') as unknown as HTMLInputElement).value = '2099-01-02';
    const weekly = query('input[name="schedule-recurrence"][value="weekly"]') as unknown as HTMLInputElement; weekly.click();
    expect(query('#schedule-date').hasAttribute('hidden')).toBe(true);
    expect((query('#schedule-weekday') as unknown as HTMLSelectElement).value).toBe('5');
    expect(query('.schedule-choice input:checked').parentElement?.textContent).toContain('Repeat weekly');
  });

  it('hides the date for daily recurrence and keeps an automatic first date for saving', async () => {
    await unlock(); click('.account-menu summary'); click('.account-menu [data-action="schedule"]');
    const daily = query('input[name="schedule-recurrence"][value="daily"]') as unknown as HTMLInputElement; daily.click();
    expect(query('#schedule-date').hasAttribute('hidden')).toBe(true);
    expect(query('#schedule-weekday').hasAttribute('hidden')).toBe(true);
    submit('#schedule-form'); await flush();
    const request = calls.find(call => call.path.endsWith('/schedules') && call.method === 'POST');
    expect(request?.body?.recurrence).toBe('daily'); expect(request?.body?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it.each(['quota', 'overview'])('does not report successful authentication failed when %s refresh fails', async stage => {
    await unlock(); loginDone = true;
    const original = window.fetch; let overviewFailed = false;
    window.fetch = vi.fn(async (path: string, options: { method?: string; body?: string }) => {
      if (stage === 'quota' && path === '/api/tasks/quota-task') return { ok: true, status: 200, json: async () => ({ status: 'failed', error: { code: 'NETWORK', message: 'fixture quota unavailable' } }) };
      if (stage === 'overview' && path === '/api/accounts' && !overviewFailed) { overviewFailed = true; throw new Error('fixture overview unavailable'); }
      return original(path, options);
    }) as unknown as Window['fetch'];
    click('#add-account'); (query('#account-alias') as unknown as HTMLInputElement).value = 'new-profile'; submit('#account-form'); await flush();
    expect((query('#account-dialog') as unknown as HTMLDialogElement).open).toBe(false);
    expect(query('#device-status').textContent).not.toBe('Sign-in failed');
    expect(query('#toast').textContent).toContain('Sign-in complete');
    expect(query(`[data-id="${connected.id}"] .auth-badge`).textContent).toContain('Signed in');
    expect(calls.some(c => c.path.endsWith('/test'))).toBe(false);
    expect(query('.device-status .spinner').hasAttribute('hidden')).toBe(true);
  });

  it('shows an unknown outcome for an unproven missing task instead of guessing from an old account', async () => {
    await unlock(); const original = window.fetch;
    window.fetch = vi.fn(async (path: string, options: { method?: string; body?: string }) => {
      if (path === '/api/tasks/login-task') return { ok: false, status: 404, json: async () => ({ error: { code: 'TASK_NOT_FOUND', message: 'fixture task missing' } }) };
      return original(path, options);
    }) as unknown as Window['fetch'];
    click('#add-account'); (query('#account-alias') as unknown as HTMLInputElement).value = 'new-profile'; submit('#account-form'); await flush();
    expect(query('#device-status').textContent).toBe('Sign-in result not confirmed');
    expect(calls.filter(c => c.path.endsWith('/status'))).toHaveLength(0);
    expect(calls.some(c => c.path.endsWith('/test'))).toBe(false);
  });

  it.each(['login', 'overview'])('does not continue an old login when the UI locks during %s', async stage => {
    await unlock(); loginDone = true;
    const original = window.fetch;
    let release!: () => void;
    window.fetch = vi.fn(async (path: string, options: { method?: string; body?: string }) => {
      const response = await original(path, options);
      if (path === (stage === 'login' ? '/api/login' : '/api/accounts')) await new Promise<void>(resolve => { release = resolve; });
      return response;
    }) as unknown as Window['fetch'];
    click('#add-account'); (query('#account-alias') as unknown as HTMLInputElement).value = 'new-profile'; submit('#account-form');
    await vi.waitFor(() => expect(release).toBeDefined());
    click('#mobile-lock'); release(); await flush();
    expect(calls.filter(c => c.path.endsWith('/status'))).toHaveLength(0);
    expect(query('#accounts-grid').children).toHaveLength(0);
    expect(query('#workspace').hasAttribute('hidden')).toBe(true);
  });

  it('loads history only on explicit action and locks without retaining sensitive DOM', async () => {
    await unlock(); click('.account-card [data-action="history"]'); await flush();
    expect(query('#details-eyebrow').textContent).toBe('ACTIVITY HISTORY'); expect(query('#details-content').textContent).toContain('Authentication error');
    click('#mobile-lock');
    expect(query('#workspace').hasAttribute('hidden')).toBe(true);
    expect(query('#accounts-grid').children).toHaveLength(0);
    expect(query('#details-content').children).toHaveLength(0);
  });

  it('mobile navigation reuses add, guide and lock without triggering upstream actions', async () => {
    await unlock();
    click('#mobile-add');
    expect((query('#account-dialog') as unknown as HTMLDialogElement).open).toBe(true);
    (query('#account-dialog') as unknown as HTMLDialogElement).close();
    click('#mobile-guide');
    expect(query('#details-eyebrow').textContent).toBe('USER GUIDE'); expect(query('#details-title').textContent).toBe('Work with Quota Pilot.');
    expect((query('#details-dialog') as unknown as HTMLDialogElement).open).toBe(true);
    click('#mobile-lock');
    expect(query('#workspace').hasAttribute('hidden')).toBe(true);
    expect(calls.map(c => c.path)).toEqual(['/api/accounts', '/api/events']);
  });

  it('quota value/caption preserve desktop text and N/A semantics after mobile reflow', async () => {
    await unlock();
    expect(query('.quota-label strong').textContent).toBe('75% remaining');
    expect(query('.quota-value').textContent).toBe('75%');
    expect(query('.quota-caption').textContent).toBe(' remaining');
    expect(document.querySelectorAll('.quota-label strong')[1]?.textContent).toBe('N/A');
    const history = query('.card-actions [data-action="history"]');
    expect(history.textContent).toBe('History');
    click('.card-actions [data-action="history"]'); await flush();
    expect(query('#details-eyebrow').textContent).toBe('ACTIVITY HISTORY'); expect(query('#details-content').textContent).toContain('Authentication error');
  });
});
