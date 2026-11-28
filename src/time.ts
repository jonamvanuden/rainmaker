import { config } from "./config.ts";

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Wall-clock parts of a moment in the schedule's time zone. */
export function zonedParts(date: Date, timeZone = config.schedule.timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: WEEKDAYS[parts.weekday as string],
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** True if a scheduled run is due at `now` and hasn't run yet today. */
export function isDue(now: Date, lastRunDate: string | null, days = config.schedule.days, time = config.schedule.time) {
  const p = zonedParts(now);
  return days.includes(p.weekday) && p.time >= time && lastRunDate !== p.date;
}

/** Next scheduled moment after `from` (minute precision). */
export function nextRun(from = new Date(), days = config.schedule.days, time = config.schedule.time): Date | null {
  const start = new Date(Math.ceil(from.getTime() / 60000) * 60000);
  for (let i = 0; i < 8 * 24 * 60; i++) {
    const d = new Date(start.getTime() + i * 60000);
    const p = zonedParts(d);
    if (days.includes(p.weekday) && p.time === time) return d;
  }
  return null;
}

