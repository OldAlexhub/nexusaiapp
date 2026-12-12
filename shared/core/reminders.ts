import {DateTime} from 'luxon';
import type {ReminderInput} from './index.js';
export function localTime(date: string, time: string, zone: string) {
  const value = DateTime.fromISO(`${date}T${time}`, { zone });
  if (
    !value.isValid ||
    value.toFormat("yyyy-MM-dd HH:mm") !== `${date} ${time}`
  )
    throw new Error(
      "This local time does not exist because of a timezone transition",
    );
  return value.toUTC().toISO()!;
}
export function reminderOccurrences(
  reminder: ReminderInput,
  from: Date,
  to: Date,
  eventAt?: string | null,
) {
  const schedule = reminder.schedule;
  if(schedule.type === "prayer")return [];
  const results: string[] = [];
  const add = (v: string) => {
    const n = Date.parse(v);
    if (n >= from.getTime() && n < to.getTime()) results.push(v);
  };
  if (!reminder.enabled) return results;
  if (schedule.type === "once") {
    add(schedule.at);
    return results;
  }
  if (schedule.type === "event") {
    if (eventAt)
      add(
        new Date(
          Date.parse(eventAt) + schedule.offsetMinutes * 60000,
        ).toISOString(),
      );
    return results;
  }
  const zone = reminder.timezone;
  let day = DateTime.fromJSDate(from)
    .setZone(zone)
    .startOf("day")
    .minus({ days: 1 });
  const end = DateTime.fromJSDate(to).setZone(zone).plus({ days: 1 });
  for (let i = 0; day < end && i < 400; i++, day = day.plus({ days: 1 })) {
    const date = day.toISODate()!;
    if (!schedule.days.includes(day.weekday)) continue;
    if (
      (schedule.start && date < schedule.start) ||
      (schedule.end && date > schedule.end)
    )
      continue;
    if (schedule.type === "interval") {
      const minute = (time: string) =>
        Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
      for (
        let value = minute(schedule.fromTime);
        value <= minute(schedule.toTime);
        value += schedule.everyMinutes
      ) {
        try {
          add(
            localTime(
              date,
              `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`,
              zone,
            ),
          );
        } catch {}
      }
      continue;
    }
    if (schedule.type === "fixed") {
      if (date < schedule.start || (schedule.end && date > schedule.end))
        continue;
      try {
        add(localTime(date, schedule.time, zone));
      } catch {
        /* Nonexistent DST wall times are skipped, never shifted silently. */
      }
    }
  }
  return [...new Set(results)].sort();
}
