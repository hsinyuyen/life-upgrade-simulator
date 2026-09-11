// Local-timezone date string (YYYY-MM-DD).
// toISOString() is UTC — in UTC+8 anything logged before 08:00 landed on the
// previous day's date, making "today's" records look like they vanished.
export const localDateStr = (d: Date = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
