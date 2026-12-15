export const DAY_MS = 86_400_000;

// Days follow WIB (UTC+7); Indonesia has no daylight saving time.
const WIB_OFFSET_MS = 7 * 3_600_000;

// The WIB calendar date of an instant, as midnight UTC of that date (the form a DATE column stores).
export function wibDay(value: Date) {
  return new Date(Math.floor((value.getTime() + WIB_OFFSET_MS) / DAY_MS) * DAY_MS);
}

// The first instant (00:00 WIB) of a calendar date returned by wibDay.
export function wibDayStart(day: Date) {
  return new Date(day.getTime() - WIB_OFFSET_MS);
}
