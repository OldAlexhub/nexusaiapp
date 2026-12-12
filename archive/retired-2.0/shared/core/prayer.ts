import {
  CalculationMethod,
  Coordinates,
  PrayerTimes,
  Madhab,
  HighLatitudeRule,
} from "adhan";
import { DateTime } from "luxon";
import tzLookup from "tz-lookup";
import {
  prayerNames,
  prayerSettingsSchema,
  type PrayerSettings,
  type ReminderInput,
} from "./index.js";

export function geographicTimezone(latitude: number, longitude: number) {
  return tzLookup(latitude, longitude);
}
export function prayerDay(input: PrayerSettings, date: string) {
  const settings = prayerSettingsSchema.parse(input);
  const local = DateTime.fromISO(date, { zone: settings.timezone });
  if (!local.isValid || local.toISODate() !== date)
    throw new Error("Invalid local date");
  const params = CalculationMethod[settings.method]();
  params.madhab = settings.madhab === "hanafi" ? Madhab.Hanafi : Madhab.Shafi;
  params.highLatitudeRule = {
    middle: HighLatitudeRule.MiddleOfTheNight,
    seventh: HighLatitudeRule.SeventhOfTheNight,
    angle: HighLatitudeRule.TwilightAngle,
  }[settings.highLatitude];
  params.adjustments = { ...params.adjustments, ...settings.adjustments };
  // Adhan reads Gregorian fields in the host timezone; supply exactly the selected date.
  const times = new PrayerTimes(
    new Coordinates(settings.latitude, settings.longitude),
    new Date(local.year, local.month - 1, local.day),
    params,
  );
  return {
    date,
    timezone: settings.timezone,
    method: settings.method,
    latitude: settings.latitude,
    longitude: settings.longitude,
    prayers: prayerNames.map((name) => {
      const calculated = times[name];
      if (!Number.isFinite(calculated.getTime()))
        return {
          name,
          calculated: null,
          at: null,
          local: null,
          iqamah: null,
          source: "unavailable",
          mosque: null,
        };
      const override = settings.overrides.find(
        (o) => o.date === date && o.prayer === name && o.kind === "adhan",
      );
      const iqamah = settings.overrides.find(
        (o) => o.date === date && o.prayer === name && o.kind === "iqamah",
      );
      const at = override
        ? localTime(date, override.time, settings.timezone)
        : DateTime.fromJSDate(calculated).toUTC().toISO()!;
      return {
        name,
        calculated: calculated.toISOString(),
        at,
        local: DateTime.fromISO(at)
          .setZone(settings.timezone)
          .toFormat("HH:mm"),
        iqamah: iqamah ? localTime(date, iqamah.time, settings.timezone) : null,
        source: override ? "mosque_override" : "calculated",
        mosque: override?.mosque ?? iqamah?.mosque ?? null,
      };
    }),
  };
}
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
  settings?: PrayerSettings,
  eventAt?: string | null,
) {
  const schedule = reminder.schedule;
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
  const zone =
    schedule.type === "prayer" && settings
      ? settings.timezone
      : reminder.timezone;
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
    } else if (settings) {
      const prayer = prayerDay(settings, date).prayers.find(
        (p) => p.name === schedule.prayer,
      );
      if (prayer?.at)
        add(
          new Date(
            Date.parse(prayer.at) + schedule.offsetMinutes * 60000,
          ).toISOString(),
        );
    }
  }
  return [...new Set(results)].sort();
}
