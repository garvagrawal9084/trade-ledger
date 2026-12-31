import { invalidInput } from "./api-error.ts";
import { isValidBusinessDate } from "./payment-validation.ts";

export function reportDates(startDate: string, endDate: string) {
  const dates: string[] = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  while (cursor.toISOString().slice(0, 10) <= endDate) {
    dates.push(cursor.toISOString().slice(0, 10));
    if (dates.length > 366) throw invalidInput("Choose a range of at most 366 days.");
    if (dates[dates.length - 1] === endDate) break;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function parseAnalyticsQuery(query: unknown) {
  if (!query || typeof query !== "object" || Array.isArray(query)) throw invalidInput("Invalid date range.");
  const { startDate, endDate, ...extra } = query as Record<string, unknown>;
  if (Object.keys(extra).length || !isValidBusinessDate(startDate) || !isValidBusinessDate(endDate) || startDate > endDate) {
    throw invalidInput("Enter valid startDate and endDate (YYYY-MM-DD), in chronological order.");
  }
  return { startDate, endDate, dates: reportDates(startDate, endDate) };
}
