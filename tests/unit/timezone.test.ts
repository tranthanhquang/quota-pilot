import { describe, expect, it } from 'vitest';
import { localDateTimeToUtc } from '../../src/web/timezone.js';

describe('schedule timezone conversion', () => {
  it.each([
    ['Asia/Ho_Chi_Minh', '2099-01-02T03:30:00.000Z'],
    ['Asia/Tokyo', '2099-01-02T01:30:00.000Z'],
    ['UTC', '2099-01-02T10:30:00.000Z'],
  ] as const)('converts 10:30 in %s to UTC', (timezone, expected) => {
    expect(localDateTimeToUtc('2099-01-02', '10:30', timezone)).toBe(expected);
  });
});
