import type { Account, QuotaSnapshot } from '../types/index.js';
import { resetCountdown } from '../core/quota/quota.js';
import { terminalText } from '../utils/errors.js';

export function accountRows(accounts: Account[]): Record<string, string>[] {
  return accounts.map(a => ({ ID: a.id, Alias: a.alias, Email: terminalText(a.email ?? 'N/A'), Plan: terminalText(a.plan ?? 'N/A'), Auth: a.authStatus,
    'Last login': a.lastLogin ?? 'N/A', 'Last checked': a.lastChecked ?? 'N/A', 'Last success': a.lastSuccessfulRequest ?? 'N/A' }));
}

export function quotaRows(snapshot: QuotaSnapshot): Record<string, string>[] {
  return (['fiveHour', 'weekly'] as const).map(key => {
    const window = snapshot[key];
    return { Window: key === 'fiveHour' ? '5 giờ' : 'Tuần', Used: window?.usedPercent == null ? 'N/A' : `${window.usedPercent}%`,
      Remaining: window?.remainingPercent == null ? 'N/A' : `${window.remainingPercent}%`, Reset: window?.resetsAt ?? 'N/A',
      Countdown: resetCountdown(window?.resetsAt ?? null),
      Status: terminalText(snapshot.limitReached ?? (window?.usedPercent == null ? 'N/A' : window.usedPercent >= 100 ? 'Đạt giới hạn quan sát được' : 'Có dữ liệu; không bảo đảm quyền gửi request')),
      Updated: snapshot.checkedAt };
  });
}

export function printable(value: unknown): string {
  return terminalText(JSON.stringify(value, null, 2));
}
