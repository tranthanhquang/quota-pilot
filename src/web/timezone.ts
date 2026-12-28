export const supportedTimezones = [
  'Asia/Ho_Chi_Minh', 'UTC', 'Asia/Tokyo', 'Asia/Singapore', 'Asia/Kolkata',
  'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles',
] as const;
export type SupportedTimezone = typeof supportedTimezones[number];
export const defaultTimezone: SupportedTimezone = 'Asia/Ho_Chi_Minh';

function offsetMs(timeZone: SupportedTimezone, instant: number): number {
  const zone = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(instant)).find(part => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /^GMT(?:(\+|-)(\d{2}):?(\d{2}))?$/.exec(zone);
  if (!match) throw new RangeError('Unsupported timezone offset');
  return match[1] ? (match[1] === '+' ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3])) * 60_000 : 0;
}

function parts(instant: number, timeZone: SupportedTimezone): Record<string, string> {
  return Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(instant)).filter(part => ['year', 'month', 'day', 'hour', 'minute'].includes(part.type)).map(part => [part.type, part.value]));
}

export function localDateTimeToUtc(date: string, time: string, timeZone: SupportedTimezone): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new RangeError('Invalid local date/time');
  const [year, month, day] = date.split('-').map(Number); const [hour, minute] = time.split(':').map(Number);
  const local = Date.UTC(year!, month! - 1, day, hour, minute);
  if (!Number.isFinite(local) || new Date(local).toISOString().slice(0, 16) !== `${date}T${time}`) throw new RangeError('Invalid local date/time');
  let instant = local - offsetMs(timeZone, local);
  instant = local - offsetMs(timeZone, instant);
  const actual = parts(instant, timeZone);
  if (`${actual.year}-${actual.month}-${actual.day}T${actual.hour}:${actual.minute}` !== `${date}T${time}`) throw new RangeError('Invalid local date/time');
  return new Date(instant).toISOString();
}

export function nextDailyRun(runAt: string, timeZone: SupportedTimezone): string {
  return nextLocalRun(runAt, timeZone, 1);
}

export function nextWeeklyRun(runAt: string, timeZone: SupportedTimezone): string {
  return nextLocalRun(runAt, timeZone, 7);
}

function nextLocalRun(runAt: string, timeZone: SupportedTimezone, days: number): string {
  const current = parts(Date.parse(runAt), timeZone);
  const nextDate = new Date(Date.UTC(Number(current.year), Number(current.month) - 1, Number(current.day) + days)).toISOString().slice(0, 10);
  return localDateTimeToUtc(nextDate, `${current.hour}:${current.minute}`, timeZone);
}
