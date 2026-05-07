const buildFormatter = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });

export interface TimeZoneParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function getTimeZoneParts(date: Date, timeZone: string): TimeZoneParts {
  const parts = buildFormatter(timeZone).formatToParts(date);

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);

  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
    hour: pick("hour"),
    minute: pick("minute"),
    second: pick("second")
  };
}

export function formatDateInTimeZone(date: Date, timeZone: string): string {
  const { year, month, day } = getTimeZoneParts(date, timeZone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function hasMarketClosed(
  date: Date,
  timeZone: string,
  graceMinutes: number
): boolean {
  const { hour, minute } = getTimeZoneParts(date, timeZone);
  const totalMinutes = hour * 60 + minute;
  return totalMinutes >= 16 * 60 + graceMinutes;
}
