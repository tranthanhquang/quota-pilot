import { z } from 'zod';
import type { Comparison, QuotaSnapshot, QuotaWindow, WindowChange } from '../../types/index.js';
import { AppError } from '../../utils/errors.js';

const windowSchema = z.object({
  usedPercent: z.number().finite().min(0).max(100).nullable().optional(),
  windowDurationMins: z.number().int().positive().nullable().optional(),
  resetsAt: z.number().int().min(0).max(253402300799).nullable().optional(),
});
const bucketSchema = z.object({
  limitId: z.string().nullable().optional(),
  primary: windowSchema.nullable().optional(),
  secondary: windowSchema.nullable().optional(),
  rateLimitReachedType: z.string().nullable().optional(),
});
const quotaSchema = z.object({
  rateLimits: bucketSchema.nullable().optional(),
  rateLimitsByLimitId: z.record(z.string(), bucketSchema).nullable().optional(),
});

export function normalizeQuota(value: unknown, now = new Date()): QuotaSnapshot {
  const parsed = quotaSchema.safeParse(value);
  if (!parsed.success) throw new AppError('PROTOCOL');
  const data = parsed.data;
  const bucket = data.rateLimitsByLimitId?.codex ??
    (data.rateLimits?.limitId == null || data.rateLimits.limitId === 'codex' ? data.rateLimits : null);
  const windows = [bucket?.primary, bucket?.secondary];
  const find = (durationMins: number): QuotaWindow | null => {
    const window = windows.find(w => w?.windowDurationMins === durationMins);
    if (!window) return null;
    const usedPercent = window.usedPercent ?? null;
    return { usedPercent, remainingPercent: usedPercent === null ? null : 100 - usedPercent,
      durationMins, resetsAt: window.resetsAt == null ? null : new Date(window.resetsAt * 1000).toISOString() };
  };
  return { checkedAt: now.toISOString(), bucket: bucket ? (bucket.limitId ?? 'codex') : null,
    fiveHour: find(300), weekly: find(10080), limitReached: bucket?.rateLimitReachedType ?? null };
}

export function compareQuota(before: QuotaSnapshot, after: QuotaSnapshot): Comparison {
  const compare = (a: QuotaWindow | null, b: QuotaWindow | null): WindowChange => ({
    usedDelta: a?.usedPercent == null || b?.usedPercent == null ? null : b.usedPercent - a.usedPercent,
    resetChanged: a?.resetsAt == null || b?.resetsAt == null ? null : a.resetsAt !== b.resetsAt,
    beforeReset: a?.resetsAt ?? null, afterReset: b?.resetsAt ?? null,
  });
  return { fiveHour: compare(before.fiveHour, after.fiveHour), weekly: compare(before.weekly, after.weekly) };
}

export function resetCountdown(resetsAt: string | null, now = Date.now()): string {
  if (resetsAt === null) return 'N/A';
  const seconds = Math.ceil((Date.parse(resetsAt) - now) / 1000);
  if (seconds <= 0) return 'Đã qua mốc; cần đọc lại quota để xác minh';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds % 86400 / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return `${days}d ${hours}h ${minutes}m ${seconds % 60}s`;
}
