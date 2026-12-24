/** Dates are plain "YYYY-MM-DD" strings. A building site has no time zones to worry about. */
export type Day = string;
export type DayUnit = "working" | "calendar";

const DAY_MS = 86_400_000;

export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(value);
}

export function shift(day: Day, by: number): Day {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);
}

export function isWorkingDay(day: Day, siteClosed: readonly Day[]): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !siteClosed.includes(day);
}

/** The first day counted is the day after `start`. */
export function countForward(start: Day, count: number, unit: DayUnit, siteClosed: readonly Day[]): Day {
  if (unit === "calendar") return shift(start, count);
  let day = start;
  for (let left = count; left > 0; ) {
    day = shift(day, 1);
    if (isWorkingDay(day, siteClosed)) left -= 1;
  }
  return day;
}
