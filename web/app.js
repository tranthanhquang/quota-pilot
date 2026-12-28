/* global document, window, fetch, setTimeout, clearTimeout, URL, localStorage, AbortController, TextDecoder */
const $ = selector => document.querySelector(selector);
let token = '';
let accounts = [];
let filter = 'all';
let generation = 0;
let pendingConfirmation;
let toastTimer;
let devicePolling = false;
let scheduleAccount;
let scheduleSubmitting = false;
let autoQuotaTimer;
let autoQuotaRunning = false;
let storeObserver;
const quotaErrors = new Map();
const busy = new Set();
const AUTO_QUOTA_INTERVAL_MS = 60_000;
const copy = {
  vi: { workspace: 'Không gian làm việc', accounts: 'Tài khoản', guide: 'Hướng dẫn sử dụng', private: 'Kết nối riêng tư', overview: 'TỔNG QUAN', overviewTitle: 'Tài khoản của bạn', overviewDescription: 'Một nơi để theo dõi quota Codex và sẵn sàng cho công việc tiếp theo.', add: 'Thêm tài khoản', welcome: 'Biết giới hạn. Giữ nhịp làm việc.', welcomeDescription: 'Theo dõi cửa sổ 5 giờ, quota tuần và mốc reset từ Codex.', yourData: 'Dữ liệu của bạn · Máy của bạn', total: 'Tổng tài khoản', totalHelp: 'Trong không gian này', authenticated: 'Đã đăng nhập', authHelp: 'Trạng thái xác thực đã lưu', limited: 'Đã chạm giới hạn', limitedHelp: 'Theo lần kiểm tra gần nhất', list: 'Danh sách tài khoản', reload: 'Tải lại danh sách', all: 'Tất cả', needLogin: 'Cần đăng nhập', search: 'Tìm tên hoặc email…', empty: 'Một khởi đầu gọn gàng.', noResults: 'Chưa tìm thấy tài khoản.', emptyDescription: 'Thêm tài khoản ChatGPT đầu tiên để theo dõi quota và quản lý phiên làm việc của bạn.', addFirst: 'Thêm tài khoản đầu tiên', lock: 'Khóa', noData: 'Không có dữ liệu', remaining: ' còn lại', used: 'Đã dùng', noEmail: 'Chưa có email', processing: 'Đang xử lý yêu cầu…', neverChecked: 'Chưa kiểm tra quota · Chỉ đọc khi bạn yêu cầu', language: 'Ngôn ngữ', appearance: 'Giao diện', preferences: 'Tùy chọn giao diện', footer: 'Quota hiển thị từ lần kiểm tra gần nhất. Mốc reset không bảo đảm quota đã khôi phục.', footerTag: 'Ít thao tác hơn. Rõ ràng hơn.', personalWorkspace: 'Không gian cá nhân', localAdmin: 'Quản trị cục bộ', historyEyebrow: 'LỊCH SỬ HOẠT ĐỘNG', historyLoading: 'Đang tải lịch sử…', historyEmpty: 'Chưa có hoạt động nào được ghi lại.', guideEyebrow: 'GÓC HƯỚNG DẪN', guideTitle: 'Làm việc cùng Quota Pilot.', logout: 'Đăng xuất', accessEyebrow: 'KHÔNG GIAN CỦA BẠN', accessTitle: 'Chào mừng trở lại.', accessDescriptionFirst: 'Quản lý tài khoản, theo dõi quota.', accessDescriptionSecond: 'Mọi thứ trong một góc làm việc.', accessKeyLabel: 'Mã truy cập quản trị', accessPlaceholder: 'Nhập mã truy cập của bạn', accessSubmit: 'Mở không gian', accessFoot: 'Mã truy cập chỉ được giữ trong bộ nhớ của tab này.', autoCheckError: 'Tự động kiểm tra quota thất bại', signOutTitle: 'Đăng xuất giao diện?', signOutDescription: 'Bạn sẽ trở về màn hình mã truy cập. Các phiên tài khoản và dữ liệu quota vẫn được giữ nguyên.', notAvailable: 'Chưa có' },
  en: { workspace: 'Workspace', accounts: 'Accounts', guide: 'User guide', private: 'Private connection', overview: 'OVERVIEW', overviewTitle: 'Your accounts', overviewDescription: 'One place to track Codex quota and stay ready for your next task.', add: 'Add account', welcome: 'Know your limits. Keep your pace.', welcomeDescription: 'Track the 5-hour window, weekly quota and reset time from Codex.', yourData: 'Your data · Your machine', total: 'Total accounts', totalHelp: 'In this workspace', authenticated: 'Signed in', authHelp: 'Saved authentication status', limited: 'At limit', limitedHelp: 'Based on the latest check', list: 'Account list', reload: 'Reload list', all: 'All', needLogin: 'Needs sign-in', search: 'Search name or email…', empty: 'A clean start.', noResults: 'No accounts found.', emptyDescription: 'Add your first ChatGPT account to track quota and manage its session.', addFirst: 'Add your first account', lock: 'Lock', noData: 'No data', remaining: ' remaining', used: 'Used', noEmail: 'No email', processing: 'Processing request…', neverChecked: 'Quota not checked · Read only when requested', language: 'Language', appearance: 'Appearance', preferences: 'Interface preferences', footer: 'Quota shown from the latest check. Reset time does not guarantee recovery.', footerTag: 'Fewer steps. More clarity.', personalWorkspace: 'Personal workspace', localAdmin: 'Local administration', historyEyebrow: 'ACTIVITY HISTORY', historyLoading: 'Loading activity history…', historyEmpty: 'No activity has been recorded yet.', guideEyebrow: 'USER GUIDE', guideTitle: 'Work with Quota Pilot.', logout: 'Sign out', accessEyebrow: 'YOUR WORKSPACE', accessTitle: 'Welcome back.', accessDescriptionFirst: 'Manage accounts and track quota.', accessDescriptionSecond: 'Everything in one workspace.', accessKeyLabel: 'Admin access key', accessPlaceholder: 'Enter your access key', accessSubmit: 'Open workspace', accessFoot: "Your access key stays in this tab's memory.", autoCheckError: 'Automatic quota check failed', signOutTitle: 'Sign out of the workspace?', signOutDescription: 'You will return to the access-key screen. Account sessions and quota data will remain unchanged.', notAvailable: 'Not available' },
};
let language = (() => { try { return localStorage.getItem('quotaPilotLanguage') === 'vi' ? 'vi' : 'en'; } catch { return 'en'; } })();
let theme = (() => { try { return localStorage.getItem('quotaPilotTheme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } })();
const t = key => copy[language][key] ?? copy.vi[key] ?? key;
let dates = new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const date = value => value ? dates.format(new Date(value)) : t('notAvailable');
const percent = value => value == null ? 'N/A' : `${Number(value.toFixed(2))}%`;
const element = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };

function localizeDialogs() {
  const en = language === 'en';
  const text = (english, vietnamese) => en ? english : vietnamese;
  const account = $('#account-dialog');
  account.querySelector('.eyebrow').textContent = text('ACCOUNT CONNECTION', 'KẾT NỐI TÀI KHOẢN');
  account.querySelector('.modal-description').textContent = text('Sign in through OpenAI in your browser. Each account has its own session.', 'Đăng nhập qua OpenAI trên trình duyệt của bạn. Mỗi tài khoản có phiên riêng biệt.');
  account.querySelector('label[for="account-alias"]').textContent = text('Display name', 'Tên hiển thị');
  $('#account-alias').placeholder = text('Example: personal or work', 'Ví dụ: personal hoặc work');
  account.querySelector('small').textContent = text('Start with a letter; use letters, numbers, hyphens or underscores.', 'Bắt đầu bằng chữ cái, dùng chữ, số, dấu gạch ngang hoặc dấu gạch dưới.');
  account.querySelector('#account-form button[type="submit"]').firstChild.nodeValue = text('Continue with OpenAI ', 'Tiếp tục với OpenAI ');
  $('#device-status').textContent = text('Creating sign-in link…', 'Đang tạo liên kết đăng nhập…');
  const instruction = $('#device-instructions'); const paragraphs = instruction.querySelectorAll('p');
  if (paragraphs[0]) paragraphs[0].textContent = text('1. Open the OpenAI sign-in page', '1. Mở trang đăng nhập OpenAI');
  if (paragraphs[1]) paragraphs[1].textContent = text('2. Finish signing in at OpenAI and return here.', '2. Hoàn tất đăng nhập trên OpenAI và quay lại trang này.');
  instruction.querySelector('a').firstChild.nodeValue = text('Open sign-in page ', 'Mở trang đăng nhập ');
  instruction.querySelector('small').textContent = text('The browser returns to the localhost callback. Finish sign-in on the same machine running Docker; the app waits up to 3 minutes.', 'Trình duyệt sẽ chuyển về callback localhost. Đăng nhập trên cùng máy đang chạy Docker; ứng dụng chờ tối đa 3 phút.');
  document.querySelectorAll('.close-dialog').forEach(button => button.setAttribute('aria-label', text('Close', 'Đóng'))); $('#rename-label').textContent = text('New display name', 'Tên hiển thị mới');
  $('#confirm-form .secondary').textContent = text('Cancel', 'Hủy');
  const schedule = $('#schedule-dialog');
  schedule.querySelector('.eyebrow').textContent = text('AUTOMATED SCHEDULE', 'LỊCH TỰ ĐỘNG');
  schedule.querySelector('.modal-description').textContent = text('This schedule sends a real request for the selected account and may consume quota.', 'Lịch sẽ gửi một request thật cho đúng tài khoản này và có thể tiêu thụ quota.');
  schedule.querySelector('label[for="schedule-date"]').textContent = text('Run date', 'Ngày chạy');
  schedule.querySelector('label[for="schedule-weekday"]').textContent = text('Weekly day', 'Thứ lặp hằng tuần');
  schedule.querySelector('label[for="schedule-time"]').textContent = text('Run time', 'Giờ chạy');
  schedule.querySelector('label[for="schedule-timezone"]').textContent = text('Time zone', 'Múi giờ');
  schedule.querySelector('legend').textContent = text('Recurrence', 'Kiểu lặp');
  const choices = schedule.querySelectorAll('.schedule-choice');
  const choiceText = en ? [['Run once', 'Only run on the selected date'], ['Repeat daily', 'Keep the same time each day'], ['Repeat weekly', 'Derive the weekday from the selected date']] : [['Chạy một lần', 'Chỉ chạy vào ngày đã chọn'], ['Lặp hằng ngày', 'Giữ nguyên giờ mỗi ngày'], ['Lặp hằng tuần', 'Tự suy ra thứ từ ngày đã chọn']];
  choices.forEach((choice, index) => { choice.querySelector('strong').textContent = choiceText[index][0]; choice.querySelector('small').textContent = choiceText[index][1]; });
  schedule.querySelector('.dialog-actions .secondary').textContent = text('Cancel', 'Hủy'); schedule.querySelector('.dialog-actions .primary').textContent = text('Save schedule', 'Lưu lịch');
  const weekdays = en ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] : ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
  schedule.querySelectorAll('#schedule-weekday option').forEach(option => { option.textContent = weekdays[Number(option.value)]; });
}

function applyPreferences() {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('[data-logo-light]').forEach(image => { image.src = theme === 'dark' ? image.dataset.logoDark : image.dataset.logoLight; });
  dates = new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const labels = { '#access-eyebrow': 'accessEyebrow', '#sidebar-workspace-name': 'personalWorkspace', '#sidebar-workspace-role': 'localAdmin', '#details-eyebrow': 'historyEyebrow', '#access-title': 'accessTitle', '#access-description-first': 'accessDescriptionFirst', '#access-description-second': 'accessDescriptionSecond', '#access-key-label': 'accessKeyLabel', '#access-key': 'accessPlaceholder', '#access-submit-label': 'accessSubmit', '#access-foot-label': 'accessFoot', '#workspace-label': 'workspace', '#breadcrumb-page': 'accounts', '#space-label': 'workspace', '#nav-accounts-label': 'accounts', '#nav-guide-label': 'guide', '#private-label': 'private', '#overview-eyebrow': 'overview', '#overview-title': 'overviewTitle', '#overview-description': 'overviewDescription', '#add-account-label': 'add', '#welcome-title': 'welcome', '#welcome-description': 'welcomeDescription', '#welcome-chip': 'yourData', '#stat-total-label': 'total', '#stat-total-help': 'totalHelp', '#stat-auth-label': 'authenticated', '#stat-auth-help': 'authHelp', '#stat-limited-label': 'limited', '#stat-limited-help': 'limitedHelp', '#accounts-heading': 'list', '#reload-label': 'reload', '#filter-all': 'all', '#filter-attention': 'needLogin', '#search': 'search', '#empty-title': 'empty', '#empty-description': 'emptyDescription', '#empty-add': 'addFirst', '#mobile-lock-label': 'lock', '#mobile-accounts-label': 'accounts', '#mobile-add-label': 'add', '#mobile-guide-label': 'guide', '#language-label': 'language', '#appearance-label': 'appearance', '#preferences-label': 'preferences', '#sidebar-language-label': 'language', '#sidebar-appearance-label': 'appearance', '#sidebar-preferences-label': 'preferences', '#sidebar-logout': 'logout', '#list-footer-label': 'footer', '#page-footer-label': 'footerTag' };
  for (const [selector, key] of Object.entries(labels)) { const node = $(selector); if (!node) continue; if (selector === '#overview-title') node.firstChild.nodeValue = t(key); else if (selector === '#accounts-heading') node.firstChild.nodeValue = t(key) + ' '; else if (selector === '#empty-description') node.textContent = t(key); else if (selector === '#search') { node.placeholder = t(key); node.setAttribute('aria-label', t(key)); } else if (selector === '#access-key') node.placeholder = t(key); else node.textContent = t(key); }
  document.querySelectorAll('[data-language]').forEach(button => button.classList.toggle('active', button.dataset.language === language));
  document.querySelectorAll('[data-theme]').forEach(button => button.classList.toggle('active', button.dataset.theme === theme));
  localizeDialogs();
}

async function api(path, method = 'GET', data) {
  const response = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(data !== undefined ? { body: JSON.stringify(data) } : {}), cache: 'no-store' });
  const value = await response.json();
  if (!response.ok) {
    if (response.status === 401) lock();
    const error = new Error(value.error?.message ?? 'Không thể hoàn tất thao tác.');
    error.code = value.error?.code; throw error;
  }
  return value;
}

function toast(message, error = false) {
  const node = $('#toast'); node.textContent = message; node.classList.toggle('error', error); node.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { node.hidden = true; }, 5500);
}

function lock() {
  if (autoQuotaTimer !== undefined) clearTimeout(autoQuotaTimer); autoQuotaTimer = undefined; autoQuotaRunning = false; quotaErrors.clear();
  storeObserver?.abort(); storeObserver = undefined;
  token = ''; generation++; accounts = []; busy.clear();
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  $('#accounts-grid').replaceChildren(); $('#details-content').replaceChildren();
  // Device-code cleanup retained: $('#device-code').textContent = '';
  $('#device-url').removeAttribute('href');
  $('#workspace').hidden = true; $('#access-screen').hidden = false; $('#access-key').value = '';
  $('#access-key').focus();
}

async function reload() {
  const current = generation;
  const value = await api('/api/accounts');
  if (current !== generation || !token) return;
  accounts = value.accounts; render();
  $('#page-error').hidden = true;
}

function render() {
  $('#nav-count').textContent = accounts.length; $('#stat-total').textContent = accounts.length;
  $('#stat-auth').textContent = accounts.filter(a => a.authStatus === 'authenticated').length;
  const withQuota = accounts.filter(a => a.quota?.fiveHour?.usedPercent != null || a.quota?.weekly?.usedPercent != null);
  $('#stat-limited').textContent = withQuota.length ? withQuota.filter(a => a.quota.limitReached || a.quota.fiveHour?.usedPercent >= 100 || a.quota.weekly?.usedPercent >= 100).length : '—';
  const term = $('#search').value.toLowerCase().trim();
  const shown = accounts.filter(a => (filter === 'all' || (filter === 'authenticated' ? a.authStatus === 'authenticated' : a.authStatus !== 'authenticated')) && `${a.alias} ${a.email ?? ''}`.toLowerCase().includes(term));
  $('#list-count').textContent = shown.length;
  const grid = $('#accounts-grid'); grid.replaceChildren();
  for (const account of shown) {
    const card = $('#account-template').content.firstElementChild.cloneNode(true);
    card.dataset.id = account.id;
    card.querySelector('h3').textContent = account.alias;
    card.querySelector('.account-avatar').textContent = account.alias.slice(0, 2).toUpperCase();
    card.querySelector('.account-email').textContent = account.email ?? t('noEmail');
    card.querySelector('.account-email').title = account.id;
    const authenticated = account.authStatus === 'authenticated';
    const badge = card.querySelector('.auth-badge');
    badge.textContent = { authenticated: `● ${t('authenticated')}`, expired: `● ${t('needLogin')}`, pending: language === 'en' ? '● Not signed in' : '● Chưa đăng nhập', logged_out: language === 'en' ? '● Signed out' : '● Đã đăng xuất' }[account.authStatus] ?? account.authStatus;
    badge.classList.toggle('attention', !authenticated);
    card.querySelector('.plan-badge').textContent = account.plan ?? 'N/A';
    for (const key of ['fiveHour', 'weekly']) {
      const row = card.querySelector(`[data-window="${key}"]`); const quota = account.quota?.[key]; const known = quota?.remainingPercent != null;
      row.querySelector('strong').replaceChildren(element('span', known ? percent(quota.remainingPercent) : 'N/A', 'quota-value'), ...(known ? [element('span', t('remaining'), 'quota-caption')] : []));
      row.querySelector('strong').classList.toggle('unknown', !known);
      const tone = !known ? 'unknown' : quota.remainingPercent <= 14 ? 'danger' : quota.remainingPercent <= 80 ? 'warning' : 'good';
      row.classList.remove('quota-good', 'quota-warning', 'quota-danger', 'quota-unknown'); row.classList.add(`quota-${tone}`);
      const bar = row.querySelector('progress'); bar.value = known ? quota.remainingPercent : 0;
      bar.setAttribute('aria-valuetext', known ? `${percent(quota.remainingPercent)}${t('remaining')}` : t('noData')); bar.setAttribute('aria-label', `${language === 'en' ? 'Quota remaining percentage' : 'Phần trăm quota còn lại'} ${key === 'fiveHour' ? (language === 'en' ? '5-hour' : '5 giờ') : (language === 'en' ? 'weekly' : 'tuần')}`);
      bar.classList.toggle('high', tone === 'warning' || tone === 'danger'); bar.classList.toggle('full-quota', tone === 'danger');
      row.querySelector('.remaining').textContent = quota?.usedPercent == null ? `${t('used')}: N/A` : `${t('used')} ${percent(quota.usedPercent)}`;
      row.querySelector('.reset').textContent = quota?.resetsAt ? `Reset ${date(quota.resetsAt)}` : 'Reset: N/A';
      row.querySelector('.reset').title = quota?.resetsAt ?? t('notAvailable');
    }
    card.querySelector('.card-updated').textContent = busy.has(account.id) ? t('processing') : account.lastChecked ? `${language === 'en' ? 'Last updated' : 'Cập nhật lần cuối'} ${date(account.lastChecked)}` : t('neverChecked');
    const cardAlert = card.querySelector('.card-alert'); const quotaError = account.quotaError ?? quotaErrors.get(account.id); cardAlert.hidden = !quotaError; if (quotaError) cardAlert.querySelector('span').textContent = `${t('autoCheckError')}: ${quotaError}`;
    card.querySelector('[data-window="fiveHour"] .quota-label > span').textContent = language === 'en' ? '5-hour quota' : 'Quota 5 giờ';
    card.querySelector('[data-window="weekly"] .quota-label > span').textContent = language === 'en' ? 'Weekly quota' : 'Quota tuần';
    const actionLabels = { status: language === 'en' ? 'Check quota' : 'Kiểm tra quota', test: language === 'en' ? 'Test' : 'Kiểm thử', history: language === 'en' ? 'History' : 'Lịch sử' };
    for (const button of card.querySelectorAll('button[data-action]')) if (actionLabels[button.dataset.action]) { button.lastChild.nodeValue = actionLabels[button.dataset.action]; const mobileLabel = button.querySelector('.mobile-only'); if (mobileLabel) mobileLabel.textContent = actionLabels[button.dataset.action]; }
    const menuLabels = { rename: language === 'en' ? 'Rename' : 'Đổi tên hiển thị', relogin: language === 'en' ? 'Sign in again' : 'Đăng nhập lại', schedule: language === 'en' ? 'Schedule test' : 'Đặt lịch kiểm thử', history: actionLabels.history, logout: language === 'en' ? 'Sign out' : 'Đăng xuất tài khoản', remove: language === 'en' ? 'Remove account' : 'Xóa tài khoản' };
    for (const button of card.querySelectorAll('.account-menu button')) button.textContent = menuLabels[button.dataset.action];
    for (const button of card.querySelectorAll('button[data-action]')) {
      if (busy.has(account.id) || (['status', 'test'].includes(button.dataset.action) && !authenticated)) button.disabled = true;
      button.addEventListener('click', () => { card.querySelector('details').open = false; void accountAction(account, button.dataset.action); });
    }
    grid.append(card);
  }
  $('#empty-state').hidden = shown.length !== 0;
  $('#empty-title').textContent = accounts.length ? t('noResults') : t('empty');
  $('#empty-description').textContent = accounts.length ? (language === 'en' ? 'Try another name or change the filter.' : 'Thử tìm tên khác hoặc thay đổi bộ lọc.') : t('emptyDescription');
  $('#empty-add').hidden = accounts.length !== 0;
}

async function poll(taskId, onProgress) {
  const current = generation;
  while (current === generation) {
    const task = await api(`/api/tasks/${taskId}`);
    if (current !== generation) throw new Error('Giao diện đã khóa.');
    onProgress?.(task);
    if (task.status === 'completed') return task.result;
    if (task.status === 'failed') throw new Error(task.error?.message ?? 'Tác vụ không thành công.');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('Giao diện đã khóa.');
}

async function remote(account, action, remove = false) {
  busy.add(account.id); render();
  try {
    const path = `/api/accounts/${account.id}${remove ? '' : `/${action}`}`;
    const started = await api(path, remove ? 'DELETE' : 'POST', action === 'status' ? {} : { confirmed: true });
    const result = await poll(started.taskId);
    if (action === 'status') resetAutoQuotaTimer();
    await reload();
    if (action === 'test') showResult(account, result);
    else toast({ status: `Đã cập nhật quota của ${account.alias}.`, logout: `Đã đăng xuất ${account.alias}; lịch sử được giữ lại.`, remove: `Đã xóa tài khoản ${account.alias}.` }[action]);
  } catch (error) { if (action === 'status' && token) resetAutoQuotaTimer(); if (token) { toast(error.message, true); await reload().catch(() => {}); } }
  finally { busy.delete(account.id); if (token) render(); }
}

async function runAutomaticQuotaChecks() {
  if (!token || autoQuotaRunning) return;
  autoQuotaRunning = true;
  try {
    for (const account of accounts.filter(item => item.authStatus === 'authenticated')) {
      if (!token) break;
      if (busy.has(account.id)) continue;
      busy.add(account.id); render();
      try {
        const started = await api(`/api/accounts/${account.id}/status`, 'POST', {});
        await poll(started.taskId);
        quotaErrors.delete(account.id);
      } catch (error) {
        if (token) quotaErrors.set(account.id, error.message);
      } finally { busy.delete(account.id); }
    }
    if (token) await reload().catch(() => {});
  } finally { autoQuotaRunning = false; if (token) { render(); resetAutoQuotaTimer(); } }
}
function startAutoQuotaChecks() {
  startStoreObserver();
}

async function startStoreObserver() {
  if (!window.ReadableStream) return;
  storeObserver?.abort();
  const controller = new AbortController(); storeObserver = controller;
  const current = generation;
  try {
    const response = await fetch('/api/events', { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, cache: 'no-store', signal: controller.signal });
    if (!response.ok || !response.body?.getReader) return;
    const reader = response.body.getReader(); const decoder = new TextDecoder();
    let buffer = '';
    while (current === generation && token) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n'); buffer = lines.pop() ?? '';
      if (lines.some(line => line === 'event: store-change')) await reload().catch(() => {});
    }
  } catch {
    if (!controller.signal.aborted && current === generation && token) setTimeout(() => { if (token && current === generation) void startStoreObserver(); }, 5_000);
  }
}
function resetAutoQuotaTimer() {
  if (autoQuotaTimer !== undefined) clearTimeout(autoQuotaTimer);
  autoQuotaTimer = token ? setTimeout(() => { autoQuotaTimer = undefined; void runAutomaticQuotaChecks(); }, AUTO_QUOTA_INTERVAL_MS) : undefined;
}
window.runAutomaticQuotaChecks = runAutomaticQuotaChecks;

function confirmAction(title, description, action, rename) {
  $('#confirm-title').textContent = title; $('#confirm-description').textContent = description;
  $('#rename-label').hidden = rename === undefined; $('#rename-input').hidden = rename === undefined;
  $('#rename-input').required = rename !== undefined; $('#rename-input').value = rename ?? '';
  $('#confirm-submit').textContent = rename !== undefined ? (language === 'en' ? 'Save changes' : 'Lưu thay đổi') : (language === 'en' ? 'Confirm' : 'Xác nhận');
  $('#confirm-submit').classList.toggle('danger-button', title.startsWith('Xóa') || title.startsWith('Đăng xuất') || title.toLowerCase().startsWith('sign out'));
  pendingConfirmation = action; $('#confirm-dialog').showModal();
}

const hcmDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
const hcmTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const hcmScheduleDate = (value, timezone) => new Intl.DateTimeFormat('vi-VN', { timeZone: timezone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
const weekdayNames = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };
const weekdayFormatter = timezone => new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'long' });
function weekdayForDate(date, timezone) { return weekdayNames[weekdayFormatter(timezone).format(new Date(`${date}T12:00:00Z`))]; }
function dateForWeekday(date, weekday) {
  const current = weekdayForDate(date, $('#schedule-timezone').value); const delta = (Number(weekday) - current + 7) % 7;
  return new Date(Date.UTC(...date.split('-').map(Number).map((part, index) => index === 1 ? part - 1 : part), 12) + delta * 86400000).toISOString().slice(0, 10);
}
function syncScheduleRepeatFromDate() { $('#schedule-weekday').value = String(weekdayForDate($('#schedule-date').value, $('#schedule-timezone').value)); }
function automaticDailyDate() {
  const timezone = $('#schedule-timezone').value; const now = new Date();
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const current = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  const selected = $('#schedule-time').value;
  return selected && selected <= current ? new Date(Date.parse(`${date}T12:00:00Z`) + 86400000).toISOString().slice(0, 10) : date;
}
function syncScheduleRepeatView() {
  const recurrence = document.querySelector('input[name="schedule-recurrence"]:checked').value;
  const weekly = recurrence === 'weekly'; const hideDate = recurrence !== 'once';
  if (recurrence === 'daily') $('#schedule-date').value = automaticDailyDate();
  $('#schedule-date').hidden = hideDate; $('#schedule-date-label').hidden = hideDate; $('#schedule-weekday').hidden = !weekly; $('#schedule-weekday-label').hidden = !weekly;
  if (weekly) syncScheduleRepeatFromDate();
}
async function loadSchedules() {
  const list = $('#schedule-list'); list.replaceChildren(element('p', language === 'en' ? 'Loading schedules…' : 'Đang tải lịch…', 'event-data'));
  try {
    const { schedules } = await api(`/api/accounts/${scheduleAccount.id}/schedules`); list.replaceChildren();
    if (!schedules.length) list.append(element('p', language === 'en' ? 'No schedules yet.' : 'Chưa có lịch nào.', 'event-data'));
    for (const schedule of schedules) {
      const row = element('div', undefined, 'schedule-row');
      const recurrence = schedule.recurrence ?? (schedule.repeatDaily ? (language === 'en' ? 'daily' : 'hằng ngày') : (language === 'en' ? 'once' : 'một lần')); row.append(element('span', `${hcmScheduleDate(schedule.runAt, schedule.timezone ?? 'Asia/Ho_Chi_Minh')} · ${schedule.timezone ?? 'Asia/Ho_Chi_Minh'} · ${recurrence}${schedule.enabled ? '' : language === 'en' ? ' · completed' : ' · đã chạy'}`));
      const remove = element('button', language === 'en' ? 'Delete' : 'Xóa'); remove.type = 'button'; remove.addEventListener('click', async () => {
        if (!window.confirm(language === 'en' ? 'Delete this schedule?' : 'Xóa lịch này?')) return;
        try { await api(`/api/accounts/${scheduleAccount.id}/schedules/${schedule.id}`, 'DELETE'); await loadSchedules(); toast(language === 'en' ? 'Schedule deleted.' : 'Đã xóa lịch.'); }
        catch (error) { toast(error.message, true); }
      }); row.append(remove); list.append(row);
    }
  } catch (error) { list.replaceChildren(element('p', error.message, 'form-error')); }
}
function openSchedule(account) {
  scheduleAccount = account;
  $('#schedule-title').textContent = language === 'en' ? `Schedule a test for ${account.alias}.` : `Đặt lịch cho ${account.alias}.`; localizeDialogs();
  $('#schedule-error').textContent = '';
  $('#schedule-date').value = hcmDate.format(new Date());
  $('#schedule-time').value = hcmTime.format(new Date(Date.now() + 60 * 60 * 1000));
  $('#schedule-timezone').value = 'Asia/Ho_Chi_Minh';
  document.querySelector('input[name="schedule-recurrence"][value="once"]').checked = true; syncScheduleRepeatView();
  $('#schedule-dialog').showModal(); void loadSchedules();
}

async function accountAction(account, action) {
  if (action === 'status') { await remote(account, action); return; }
  if (action === 'relogin') { confirmAction(language === 'en' ? `Reconnect ${account.alias}?` : `Đăng nhập lại ${account.alias}?`, language === 'en' ? 'The old session will be signed out. Finish sign-in with the same identity.' : 'Phiên cũ của tài khoản này sẽ được đăng xuất. Hãy đăng nhập đúng danh tính đã lưu.', () => openAccount(account)); return; }
  if (action === 'history') { await showHistory(account); return; }
  if (action === 'schedule') { openSchedule(account); return; }
  if (action === 'rename') {
    confirmAction(language === 'en' ? 'Rename account' : 'Đổi tên hiển thị', language === 'en' ? `Rename ${account.email ?? account.alias}. Account and history stay unchanged.` : `Đổi tên cho ${account.email ?? account.alias}. Tài khoản và lịch sử được giữ nguyên.`, async () => {
      try { await api(`/api/accounts/${account.id}`, 'PATCH', { alias: $('#rename-input').value }); await reload(); toast('Đã cập nhật tên hiển thị.'); }
      catch (error) { toast(error.message, true); }
    }, account.alias); return;
  }
  if (action === 'test') { confirmAction(language === 'en' ? `Test ${account.alias}?` : `Kiểm thử ${account.alias}?`, language === 'en' ? 'Send a real request that may consume quota. The tool reads before/after quota for this account and never retries automatically.' : 'Gửi một request thật, có tiêu thụ quota. Công cụ đọc quota trước/sau, chỉ dùng tài khoản này và không tự thử lại.', () => remote(account, 'test')); return; }
  if (action === 'logout') { confirmAction(language === 'en' ? `Sign out ${account.alias}?` : `Đăng xuất ${account.alias}?`, language === 'en' ? 'Remove this account’s local authentication session. Quota history is retained.' : 'Xóa phiên xác thực cục bộ của tài khoản này. Lịch sử quota vẫn được giữ.', () => remote(account, 'logout')); return; }
  if (action === 'remove') confirmAction(language === 'en' ? `Remove ${account.alias}?` : `Xóa ${account.alias}?`, language === 'en' ? 'Sign out, then delete this account and all of its history. This cannot be undone.' : 'Đăng xuất rồi xóa thông tin và toàn bộ lịch sử của tài khoản này. Thao tác không thể hoàn tác.', () => remote(account, 'remove', true));
}

function openAccount(existing) {
  if (devicePolling) { toast('Một yêu cầu đăng nhập đang chờ hoàn tất.', true); return; }
  $('#account-dialog-title').textContent = existing ? (language === 'en' ? `Reconnect ${existing.alias}.` : `Kết nối lại ${existing.alias}.`) : (language === 'en' ? 'Add an account.' : 'Thêm một tài khoản.'); localizeDialogs();
  $('#account-alias').value = ''; $('#account-form-error').textContent = ''; $('#device-error').textContent = '';
  $('#account-form').hidden = Boolean(existing); $('#device-step').hidden = !existing;
  $('#device-instructions').hidden = true; $('#device-status').textContent = 'Đang tạo liên kết đăng nhập…';
  $('.device-status .spinner').hidden = false;
  $('#account-dialog').showModal();
  if (existing) void startLogin({ account: existing.id });
}

async function startLogin(input) {
  const current = generation;
  let account;
  devicePolling = true;
  $('.device-status').setAttribute('aria-busy', 'true');
  $('#account-form').hidden = true; $('#device-step').hidden = false;
  try {
    const started = await api('/api/login', 'POST', input);
    if (!token || generation !== current) return;
    account = await poll(started.taskId, task => {
      if (!task.instructions) return;
      const url = new URL(task.instructions.url);
      if (url.protocol !== 'https:' || !['auth.openai.com', 'auth0.openai.com', 'chatgpt.com'].includes(url.hostname)) throw new Error(language === 'en' ? 'The sign-in URL is invalid.' : 'URL đăng nhập không hợp lệ.');
      if (task.instructions.userCode) throw new Error(language === 'en' ? 'Device-code sign-in is temporarily unavailable in the UI.' : 'Phương thức mã thiết bị đang tạm ngưng trên giao diện.');
      $('#device-url').href = url.href;
      // Device-code rendering retained: $('#device-code').textContent = task.instructions.userCode;
      $('#device-instructions').hidden = false; $('#device-status').textContent = language === 'en' ? 'Waiting for you to sign in in the OpenAI browser' : 'Chờ bạn đăng nhập trên trình duyệt OpenAI';
    });
  } catch (error) {
    if (token && generation === current) {
      $('#device-error').textContent = error.message;
      $('#device-status').textContent = error.code === 'TASK_NOT_FOUND' ? (language === 'en' ? 'Sign-in result not confirmed' : 'Chưa xác nhận kết quả đăng nhập') : (language === 'en' ? 'Sign-in failed' : 'Đăng nhập thất bại');
      await reload().catch(() => {});
    }
  }
  finally {
    devicePolling = false; $('.device-status .spinner').hidden = true; $('.device-status').setAttribute('aria-busy', 'false');
    $('#device-instructions').hidden = true; $('#device-url').removeAttribute('href');
    // Device-code cleanup retained: $('#device-code').textContent = '';
  }
  if (!account || !token || generation !== current) return;
  if ($('#account-dialog').open) $('#account-dialog').close();
  busy.add(account.id);
  try {
    await reload();
    if (!token || generation !== current) return;
    const started = await api(`/api/accounts/${account.id}/status`, 'POST', {});
    if (!token || generation !== current) return;
    const quota = await poll(started.taskId);
    await reload();
    if (token && generation === current) toast(quota.fiveHour == null && quota.weekly == null
      ? (language === 'en' ? 'Sign-in complete; quota is not available yet. You can check quota again later.' : 'Đăng nhập đã hoàn tất; nguồn chưa cung cấp quota. Bạn có thể Kiểm tra quota lại sau.')
      : (language === 'en' ? `Connected and read quota for ${account.alias}.` : `Đã kết nối và đọc quota của ${account.alias}.`));
  } catch (error) {
    if (token && generation === current) {
      toast(`${language === 'en' ? 'Sign-in complete, but quota could not be refreshed' : 'Đăng nhập đã hoàn tất, nhưng chưa cập nhật được quota'}: ${error.message}`, true);
      await reload().catch(() => {});
    }
  } finally { busy.delete(account.id); if (token && generation === current) render(); }
}

const eventNames = () => language === 'en' ? { login: 'Signed in', logout: 'Signed out', quota_check: 'Quota check', test_request: 'Test request', reset_change: 'Reset changed', auth_error: 'Authentication error', rate_limit_error: 'Rate limit reached', error: 'Operation error' } : { login: 'Đăng nhập thành công', logout: 'Đăng xuất', quota_check: 'Kiểm tra quota', test_request: 'Request kiểm thử', reset_change: 'Mốc reset thay đổi', auth_error: 'Lỗi xác thực', rate_limit_error: 'Chạm giới hạn sử dụng', error: 'Thao tác gặp lỗi' };
async function showHistory(account) {
  $('#details-eyebrow').textContent = t('historyEyebrow'); $('#details-title').textContent = account.alias;
  const content = $('#details-content'); content.replaceChildren(element('p', t('historyLoading'), 'modal-description'));
  $('#details-dialog').showModal();
  try {
    const labels = language === 'en' ? { fiveHour: '5-hour', weekly: 'Weekly', used: 'used', result: 'Result', completed: 'Completed', partial: 'Insufficient data after request', failed: 'Failed', errorCode: 'Error code', sessionDeleted: 'Session removed; history retained.', identityVerified: 'Account identity verified.' } : { fiveHour: '5 giờ', weekly: 'Tuần', used: 'đã dùng', result: 'Kết quả', completed: 'Hoàn tất', partial: 'Chưa đủ dữ liệu sau request', failed: 'Không thành công', errorCode: 'Mã lỗi', sessionDeleted: 'Phiên đã xóa; lịch sử được giữ lại.', identityVerified: 'Danh tính tài khoản đã được xác minh.' };
    const { events } = await api(`/api/accounts/${account.id}/history?limit=30`); content.replaceChildren();
    if (!events.length) content.append(element('p', t('historyEmpty'), 'modal-description'));
    for (const event of events) {
      const row = element('article', undefined, 'history-event');
      const heading = element('div', undefined, 'event-heading'); heading.append(element('strong', eventNames()[event.kind] ?? event.kind), element('time', date(event.createdAt))); row.append(heading);
      const detail = element('div', undefined, 'event-data'); const data = event.data;
      if (event.kind === 'quota_check') detail.textContent = `${labels.fiveHour}: ${percent(data.fiveHour?.usedPercent)} ${labels.used} · ${labels.weekly}: ${percent(data.weekly?.usedPercent)} ${labels.used}`;
      else if (event.kind === 'test_request') detail.textContent = `${labels.result}: ${{ completed: labels.completed, partial: labels.partial, failed: labels.failed }[data.status] ?? data.status}. ${data.errorCode ?? data.afterErrorCode ?? ''}`;
      else if (event.kind === 'reset_change') detail.textContent = `${data.window === 'fiveHour' ? labels.fiveHour : labels.weekly}: ${date(data.before)} → ${date(data.after)}`;
      else if (data.code) detail.textContent = `${labels.errorCode}: ${data.code}`;
      else detail.textContent = event.kind === 'logout' ? labels.sessionDeleted : labels.identityVerified;
      row.append(detail); content.append(row);
    }
  } catch (error) { content.replaceChildren(element('p', error.message, 'form-error')); }
}

function showResult(account, result) {
  const labels = language === 'en' ? { eyebrow: 'QUOTA COMPARISON', test: 'Test', window: 'Window', before: 'Before', after: 'After', change: 'Change', fiveHour: '5-hour', weekly: 'Weekly', completed: 'Test completed.', partial: 'Test sent; quota after the request is unavailable.', failed: 'Test request failed.', reset: 'Reset', errorCode: 'Error code' } : { eyebrow: 'SO SÁNH QUOTA', test: 'Kiểm thử', window: 'Cửa sổ', before: 'Trước', after: 'Sau', change: 'Thay đổi', fiveHour: '5 giờ', weekly: 'Tuần', completed: 'Request đã hoàn tất.', partial: 'Request đã gửi, chưa đọc được quota sau request.', failed: 'Request kiểm thử không thành công.', reset: 'Reset', errorCode: 'Mã lỗi' };
  $('#details-eyebrow').textContent = labels.eyebrow; $('#details-title').textContent = `${labels.test} · ${account.alias}`;
  const content = $('#details-content'); content.replaceChildren();
  const statusLabels = { completed: labels.completed, partial: labels.partial, failed: labels.failed };
  content.append(element('p', statusLabels[result.status] ?? result.status, 'modal-description'));
  const table = element('table', undefined, 'comparison-table');
  const head = element('thead'); const heading = element('tr');
  for (const title of [labels.window, labels.before, labels.after, labels.change]) heading.append(element('th', title));
  head.append(heading); table.append(head); const tbody = element('tbody');
  for (const key of ['fiveHour', 'weekly']) {
    const tr = element('tr'); const delta = result.comparison?.[key]?.usedDelta;
    for (const text of [key === 'fiveHour' ? labels.fiveHour : labels.weekly, percent(result.before[key]?.usedPercent), percent(result.after?.[key]?.usedPercent), delta == null ? 'N/A' : `${delta > 0 ? '+' : ''}${Number(delta.toFixed(2))} ${language === 'en' ? 'percentage points' : 'điểm %'}`]) tr.append(element('td', text));
    tbody.append(tr);
  }
  table.append(tbody); content.append(table);
  for (const key of ['fiveHour', 'weekly']) {
    const change = result.comparison?.[key];
    content.append(element('p', `${key === 'fiveHour' ? labels.fiveHour : labels.weekly} · ${labels.reset}: ${change?.beforeReset ? date(change.beforeReset) : 'N/A'} → ${change?.afterReset ? date(change.afterReset) : 'N/A'}`, 'event-data'));
  }
  if (result.response) content.append(element('pre', result.response, 'result-text'));
  if (result.errorCode || result.afterErrorCode) content.append(element('p', `${labels.errorCode}: ${result.errorCode ?? result.afterErrorCode}`, 'form-error'));
  content.append(element('p', language === 'en' ? 'Usage may be rounded or updated late. A test request does not guarantee a new quota window.' : 'Mức sử dụng có thể được làm tròn hoặc cập nhật trễ. Request không bảo đảm bắt đầu cửa sổ quota mới.', 'modal-description'));
  $('#details-dialog').showModal();
}

$('#access-form').addEventListener('submit', async event => {
  event.preventDefault(); const button = event.submitter; button.disabled = true; $('#access-error').textContent = '';
  token = $('#access-key').value.trim();
  try { await reload(); $('#access-key').value = ''; $('#access-screen').hidden = true; $('#workspace').hidden = false; startAutoQuotaChecks(); $('#add-account').focus(); }
  catch (error) { token = ''; $('#access-error').textContent = error.message; }
  finally { button.disabled = false; }
});
$('#mobile-lock').addEventListener('click', lock);
$('#mobile-add').addEventListener('click', () => openAccount());
$('#mobile-accounts').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
$('#add-account').addEventListener('click', () => openAccount()); $('#empty-add').addEventListener('click', () => openAccount());
$('#account-form').addEventListener('submit', event => { event.preventDefault(); void startLogin({ alias: $('#account-alias').value }); });
$('#confirm-form').addEventListener('submit', event => { event.preventDefault(); $('#confirm-dialog').close(); void pendingConfirmation?.(); pendingConfirmation = undefined; });
$('#schedule-form').addEventListener('submit', async event => {
  event.preventDefault(); if (scheduleSubmitting) return; scheduleSubmitting = true; const submitButton = $('#schedule-form button[type="submit"]'); submitButton.disabled = true; $('#schedule-error').textContent = '';
  const recurrence = document.querySelector('input[name="schedule-recurrence"]:checked').value;
  try {
    await api(`/api/accounts/${scheduleAccount.id}/schedules`, 'POST', { date: $('#schedule-date').value, time: $('#schedule-time').value, timezone: $('#schedule-timezone').value, recurrence, confirmed: true });
    await loadSchedules(); toast(language === 'en' ? 'Schedule saved.' : 'Đã lưu lịch kiểm thử.');
  } catch (error) { $('#schedule-error').textContent = error.message; }
  finally { scheduleSubmitting = false; submitButton.disabled = false; }
});
document.querySelectorAll('input[name="schedule-recurrence"]').forEach(input => input.addEventListener('change', syncScheduleRepeatView));
$('#schedule-date').addEventListener('change', () => { if (document.querySelector('input[name="schedule-recurrence"]:checked').value === 'weekly') syncScheduleRepeatFromDate(); });
$('#schedule-timezone').addEventListener('change', () => { const recurrence = document.querySelector('input[name="schedule-recurrence"]:checked').value; if (recurrence === 'weekly') syncScheduleRepeatFromDate(); if (recurrence === 'daily') $('#schedule-date').value = automaticDailyDate(); });
$('#schedule-time').addEventListener('change', () => { if (document.querySelector('input[name="schedule-recurrence"]:checked').value === 'daily') $('#schedule-date').value = automaticDailyDate(); });
$('#schedule-weekday').addEventListener('change', () => { $('#schedule-date').value = dateForWeekday($('#schedule-date').value, $('#schedule-weekday').value); });
document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
$('#account-dialog').addEventListener('close', () => { if (devicePolling && token) toast(language === 'en' ? 'Sign-in is still waiting for OpenAI; the request will expire automatically.' : 'Đăng nhập vẫn đang chờ OpenAI; yêu cầu sẽ tự hết hạn.'); });
// Device-code copy handler retained, temporarily disabled:
// $('#copy-code').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#device-code').textContent); toast('Đã sao chép mã thiết bị.'); } catch { toast('Hãy chọn và sao chép mã trực tiếp.', true); } });
$('#search').addEventListener('input', render);
document.querySelectorAll('.filter').forEach(button => button.addEventListener('click', () => { filter = button.dataset.filter; document.querySelectorAll('.filter').forEach(b => { b.classList.toggle('active', b === button); b.setAttribute('aria-pressed', String(b === button)); }); render(); }));
$('#reload-accounts').addEventListener('click', async event => { const button = event.currentTarget; button.disabled = true; try { await reload(); toast('Đã tải danh sách đã lưu.'); } catch (error) { $('#page-error').textContent = error.message; $('#page-error').hidden = false; } finally { button.disabled = false; } });
$('#nav-accounts').addEventListener('click', () => $('#accounts-heading').scrollIntoView({ behavior: 'smooth' }));
function openGuide() {
  const guide = language === 'en' ? { eyebrow: 'USER GUIDE', title: 'Work with Quota Pilot.', blocks: [['01 · Connect an account', 'Choose Add account, name it, open the OpenAI link and finish sign-in on the same machine running the app. Never enter your ChatGPT password here.'], ['02 · Check quota', 'Choose Check quota on the intended account card. The page reads saved data; reload does not send a model request. N/A means no data is available.'], ['03 · Test deliberately', 'Choose Test and confirm before sending a request that can consume quota. The tool shows before/after usage and saves history.'], ['04 · Your data stays with you', 'Data is stored on your machine or Docker volume. The web access key is not your ChatGPT password. Reloading or closing the tab locks the interface.']] } : { eyebrow: t('guideEyebrow'), title: t('guideTitle'), blocks: [['01 · Kết nối tài khoản', 'Chọn Thêm tài khoản, đặt tên, mở liên kết OpenAI và hoàn tất đăng nhập trên cùng máy đang chạy ứng dụng. Bạn không nhập mật khẩu ChatGPT ở đây.'], ['02 · Kiểm tra quota', 'Chọn Kiểm tra quota trên đúng thẻ tài khoản. Trang chỉ hiển thị dữ liệu đã lưu; tải lại danh sách không gửi request tới model. N/A nghĩa là chưa có dữ liệu.'], ['03 · Kiểm thử có chủ đích', 'Chọn Kiểm thử và xác nhận trước khi gửi một request có tiêu thụ quota. Công cụ hiển thị chênh lệch trước/sau và lưu lịch sử.'], ['04 · Dữ liệu ở lại với bạn', 'Thông tin được lưu trên máy hoặc volume Docker của bạn. Mã truy cập web không phải mật khẩu ChatGPT. Đóng/tải lại tab sẽ khóa giao diện; tác vụ đang chạy vẫn hoàn tất hoặc hết hạn.']] };
  $('#details-eyebrow').textContent = guide.eyebrow; $('#details-title').textContent = guide.title;
  const content = $('#details-content'); content.replaceChildren();
  for (const [title, text] of guide.blocks) {
    const block = element('section', undefined, 'history-event'); block.append(element('strong', title), element('p', text, 'event-data')); content.append(block);
  }
  $('#details-dialog').showModal();
}
$('#nav-guide').addEventListener('click', openGuide);
$('#mobile-guide').addEventListener('click', openGuide);

function toggleWorkspaceMenu(event) { event?.stopPropagation(); const menu = $('#workspace-options'); const open = menu.hidden; menu.hidden = !open; $('#workspace-menu').setAttribute('aria-expanded', String(open)); }
function toggleSidebarMenu(event) { event?.stopPropagation(); const menu = $('#sidebar-options'); const open = menu.hidden; menu.hidden = !open; $('#sidebar-menu').setAttribute('aria-expanded', String(open)); }
$('#workspace-menu').addEventListener('click', toggleWorkspaceMenu);
$('#sidebar-menu').addEventListener('click', toggleSidebarMenu);
$('#sidebar-logout').addEventListener('click', event => { event.stopPropagation(); $('#sidebar-options').hidden = true; $('#sidebar-menu').setAttribute('aria-expanded', 'false'); confirmAction(t('signOutTitle'), t('signOutDescription'), lock); });
document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => { language = button.dataset.language; try { localStorage.setItem('quotaPilotLanguage', language); } catch { /* preferences are optional */ } applyPreferences(); render(); }));
document.querySelectorAll('[data-theme]').forEach(button => button.addEventListener('click', () => { theme = button.dataset.theme; try { localStorage.setItem('quotaPilotTheme', theme); } catch { /* preferences are optional */ } applyPreferences(); }));
document.addEventListener('click', event => { if (!event.target.closest('.workspace-switcher')) { $('#workspace-options').hidden = true; $('#workspace-menu').setAttribute('aria-expanded', 'false'); } if (!event.target.closest('.sidebar-actions')) { $('#sidebar-options').hidden = true; $('#sidebar-menu').setAttribute('aria-expanded', 'false'); } });
applyPreferences();
