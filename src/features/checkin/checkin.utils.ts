/**
 * Check-in utilities — pure functions, zero side-effects.
 *
 * Extracted from checkin.service.ts so they can be tested and used
 * independently of any Supabase dependency.
 */

/**
 * Returns true if the given check-in timestamp is from today (local time).
 */
export function isCheckedInToday(checkedInAt: string | null | undefined): boolean {
  if (!checkedInAt) return false;
  const checkedDate = new Date(checkedInAt);
  const today = new Date();
  return (
    checkedDate.getFullYear() === today.getFullYear() &&
    checkedDate.getMonth() === today.getMonth() &&
    checkedDate.getDate() === today.getDate()
  );
}

/**
 * Given a profile's check_in_frequency_days and a last check-in timestamp,
 * returns a human-readable string for how long until the next check-in is due.
 * e.g. "1 day 4 hours", "3 hours 20 min", "overdue", "now"
 */
export function nextCheckInDue(
  lastCheckedInAt: string | null,
  frequencyDays: number,
): string {
  if (!lastCheckedInAt) return 'now';

  const last = new Date(lastCheckedInAt);
  const dueAt = new Date(last.getTime() + frequencyDays * 24 * 60 * 60 * 1000);
  const diffMs = dueAt.getTime() - Date.now();

  if (diffMs <= 0) return 'overdue';

  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  const d = (n: number, unit: string) => `${n} ${unit}${n !== 1 ? 's' : ''}`;

  if (days > 0 && hours > 0) return `${d(days, 'day')} ${d(hours, 'hour')}`;
  if (days > 0) return d(days, 'day');
  if (hours > 0 && minutes > 0) return `${d(hours, 'hour')} ${minutes} min`;
  if (hours > 0) return d(hours, 'hour');
  return `${minutes} min`;
}

/**
 * Whether the member has reached the configured local reminder time for the
 * next calendar check-in. This mirrors the server's calendar-based schedule
 * for the device's current time zone.
 */
export function isCheckInDue(
  lastCheckedInAt: string | null | undefined,
  frequencyDays: number,
  reminderTime: string | null | undefined,
): boolean {
  const now = new Date();
  const [hours = '20', minutes = '00'] = (reminderTime ?? '20:00').split(':');
  const reminderHour = Number.parseInt(hours, 10);
  const reminderMinute = Number.parseInt(minutes, 10);
  const dueToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    Number.isFinite(reminderHour) ? reminderHour : 20,
    Number.isFinite(reminderMinute) ? reminderMinute : 0,
    0,
    0,
  );

  if (now < dueToday) return false;
  if (!lastCheckedInAt) return true;

  const last = new Date(lastCheckedInAt);
  const lastCalendarDay = new Date(last.getFullYear(), last.getMonth(), last.getDate());
  const todayCalendarDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysSinceLastCheckIn = Math.floor(
    (todayCalendarDay.getTime() - lastCalendarDay.getTime()) / (24 * 60 * 60 * 1000),
  );

  return daysSinceLastCheckIn >= Math.max(1, frequencyDays);
}
