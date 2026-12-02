const pad = (n: number): string => String(n).padStart(2, '0');

/** YYYY-MM-DD in the device's LOCAL timezone (never UTC, so late-night logs stay on the right day). */
export const localDateStr = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Parse YYYY-MM-DD as a local date (noon, so DST shifts cannot change the day). */
export function parseLocalDate(date: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Invalid date string: "${date}" (expected YYYY-MM-DD)`);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
}

export function addDays(date: string, days: number): string {
  const d = parseLocalDate(date);
  d.setDate(d.getDate() + days);
  return localDateStr(d);
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function formatDateLabel(date: string, today: string = localDateStr()): string {
  const d = parseLocalDate(date);
  const base = `${d.getMonth() + 1}/${d.getDate()} 週${WEEKDAYS[d.getDay()]}`;
  if (date === today) return `今天 · ${base}`;
  if (date === addDays(today, -1)) return `昨天 · ${base}`;
  return base;
}
