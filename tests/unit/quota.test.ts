import { describe, expect, it } from 'vitest';
import { compareQuota, normalizeQuota, resetCountdown } from '../../src/core/quota/quota.js';

const now = new Date('2026-01-01T00:00:00Z');
const win = (usedPercent: number | null, windowDurationMins = 300, resetsAt: number | null = 1767240000) => ({ usedPercent, windowDurationMins, resetsAt });

describe('quota boundaries and comparison', () => {
  it('uses explicit codex bucket and duration rather than primary slot', () => {
    const snapshot = normalizeQuota({ rateLimits: { limitId: 'other', primary: win(99) }, rateLimitsByLimitId: {
      codex: { limitId: 'codex', primary: win(40, 10080), secondary: win(25) }, other: { primary: win(99) },
    } }, now);
    expect(snapshot.fiveHour).toMatchObject({ usedPercent: 25, remainingPercent: 75, durationMins: 300, resetsAt: '2026-01-01T04:00:00.000Z' });
    expect(snapshot.weekly?.usedPercent).toBe(40);
    expect(snapshot.checkedAt).toBe(now.toISOString());
  });

  it('preserves missing data and rejects unrelated/unknown windows', () => {
    expect(normalizeQuota({}, now)).toEqual({ checkedAt: now.toISOString(), bucket: null, fiveHour: null, weekly: null, limitReached: null });
    expect(normalizeQuota({ rateLimits: { primary: win(25, 15) } }).fiveHour).toBeNull();
    expect(normalizeQuota({ rateLimits: { limitId: 'other', primary: win(25) } }).fiveHour).toBeNull();
    const snapshot = normalizeQuota({ rateLimits: { primary: win(null, 300, null) } });
    expect(snapshot.fiveHour).toMatchObject({ usedPercent: null, remainingPercent: null, resetsAt: null });
  });

  it.each([-1, 101, '25', Infinity])('rejects invalid upstream percentage %s', value => {
    expect(() => normalizeQuota({ rateLimits: { primary: { ...win(25), usedPercent: value } } })).toThrowError(expect.objectContaining({ code: 'PROTOCOL' }));
  });

  it('compares actual percentages and reset changes, retaining unknowns', () => {
    const before = normalizeQuota({ rateLimits: { primary: win(25) } }, now);
    const after = normalizeQuota({ rateLimits: { primary: win(20, 300, 1767243600) } }, now);
    expect(compareQuota(before, after).fiveHour).toMatchObject({ usedDelta: -5, resetChanged: true });
    expect(compareQuota(before, after).weekly).toEqual({ usedDelta: null, resetChanged: null, beforeReset: null, afterReset: null });
  });

  it('countdown never treats an elapsed reset as recovered quota', () => {
    expect(resetCountdown(null)).toBe('N/A');
    expect(resetCountdown('2026-01-01T01:02:03Z', now.getTime())).toBe('0d 1h 2m 3s');
    expect(resetCountdown(now.toISOString(), now.getTime())).toContain('cần đọc lại');
  });
});
