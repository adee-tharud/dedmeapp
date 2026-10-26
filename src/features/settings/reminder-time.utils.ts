export const DEFAULT_REMINDER_TIME = '20:00';

/** Ensures a server value is a valid 24-hour HH:mm time, with 8:00 PM as the fallback. */
export function normalizeReminderTime(value?: string | null): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? '');
  if (!match) return DEFAULT_REMINDER_TIME;

  const hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  if (!Number.isInteger(hours) || hours < 0 || hours > 23 || !Number.isInteger(minutes) || minutes < 0 || minutes > 59) {
    return DEFAULT_REMINDER_TIME;
  }

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** Formats the stored 24-hour time using the person's device locale. */
export function formatReminderTime(value?: string | null): string {
  const [hours, minutes] = normalizeReminderTime(value).split(':').map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

/** Creates a local Date for the native time picker without changing the chosen clock time. */
export function reminderTimeToDate(value?: string | null): Date {
  const [hours, minutes] = normalizeReminderTime(value).split(':').map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/** Converts a native time-picker selection into the server's time-without-time-zone format. */
export function dateToReminderTime(value: Date): string {
  return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
}
