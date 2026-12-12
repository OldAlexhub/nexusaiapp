import { z } from "zod";

export const modules = [
  "memory",
  "meetings",
  "family",
  "academy",
  "worship",
  "projects",
  "assistant",
] as const;
export type Module = (typeof modules)[number];
export const classifications = [
  "personal",
  "family",
  "professional",
  "religious",
  "restricted",
] as const;
export const kinds = [
  "memory",
  "task",
  "meeting",
  "briefing",
  "action",
  "decision",
  "person",
  "event",
  "idea",
  "subject",
  "lesson",
  "learning_session",
  "flashcard",
  "assessment",
  "worship_goal",
  "worship_log",
  "islamic_content",
  "bookmark",
  "project",
  "project_session",
  "milestone",
  "issue",
] as const;
export type Kind = (typeof kinds)[number];
export const statuses = [
  "active",
  "proposed",
  "confirmed",
  "in_progress",
  "waiting",
  "completed",
  "archived",
  "rejected",
] as const;
export const kindModule: Record<Kind, Module> = {
  memory: "memory",
  task: "memory",
  meeting: "meetings",
  briefing: "meetings",
  action: "meetings",
  decision: "meetings",
  person: "memory",
  event: "memory",
  idea: "memory",
  subject: "academy",
  lesson: "academy",
  learning_session: "academy",
  flashcard: "academy",
  assessment: "academy",
  worship_goal: "worship",
  worship_log: "worship",
  islamic_content: "worship",
  bookmark: "worship",
  project: "projects",
  project_session: "projects",
  milestone: "projects",
  issue: "projects",
};
const text = z.string().max(500000),
  short = z.string().max(500),
  optionalText = short.optional();
export const iso = z.string().datetime({ offset: true });
export const uuid = z.string().uuid();
const audioProvenance = z.object({ conversationId: uuid, part: z.number().int().min(0).max(100000), startedAt: iso, endedAt: iso,
  chunkIds: z.array(uuid).max(500).default([]), sources: z.array(z.enum(["phone", "watch"])).max(2).default([]),
  languages: z.array(z.string().max(10)).max(10).default([]), ownerLabelled: z.boolean().default(false) }).strict();
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const timeOnly = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const timezone = z.string().refine((v) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: v });
    return true;
  } catch {
    return false;
  }
}, "Use an IANA timezone");
export const categories = [
  "personal_fact",
  "preference",
  "idea",
  "commitment",
  "decision",
  "goal",
  "relationship",
  "learning",
  "project",
  "meeting",
  "reference",
  "temporary",
] as const;
export const dataSchemas = {
  memory: z
    .object({
      category: z.enum(categories).default("reference"),
      verification: z
        .enum(["unverified", "inferred", "confirmed"])
        .default("unverified"),
      entities: z.array(short).max(50).default([]),
      expiresAt: iso.nullable().optional(),
      capture: z.object({ sessionId: uuid, sequence: z.number().int().nonnegative(),
        durationMs: z.number().int().positive().max(60000), discontinuity: z.boolean() }).strict().optional(),
      // Phone/watch recording provenance (server-built transcripts and conversation overviews).
      audio: audioProvenance.optional(),
    })
    .strict(),
  task: z
    .object({
      owner: optionalText,
      deliverable: optionalText,
      successCriteria: optionalText,
      dependencies: z.array(uuid).max(30).default([]),
      nextReviewAt: iso.nullable().optional(),
      recurrence: z
        .enum(["none", "daily", "weekly", "monthly"])
        .default("none"),
    })
    .strict(),
  meeting: z
    .object({
      agenda: text.default(""),
      participants: z.array(short).max(50).default([]),
      summary: text.default(""),
      location: optionalText,
      nativeSummary: text.default(""),
      lessonsLearned: z.array(short).max(30).default([]),
      wentWell: z.array(short).max(30).default([]),
      improvements: z.array(short).max(30).default([]),
      decisionsNeeded: z.array(short).max(30).default([]),
      sourceProvider: z
        .enum(["memomind", "import", "manual", "recording"])
        .default("manual"),
      analysisProvider: z
        .enum(["memomind", "chatgpt_android", "nexus_llm", "none"])
        .default("none"),
      dateKnown: z.boolean().default(false),
      // Set when the meeting report was generated from a phone/watch recording.
      audio: audioProvenance.optional(),
    })
    .strict(),
  briefing: z
    .object({
      script: text.default(""),
      talkingPoints: z.array(short).max(30).default([]),
      targetMinutes: z.number().min(1).max(120).default(3),
      references: z.array(short).max(30).default([]),
    })
    .strict(),
  action: z
    .object({
      owner: optionalText,
      deliverable: optionalText,
      successCriteria: optionalText,
      sourceExcerpt: text.default(""),
      sourceLine: z.number().int().positive().optional(),
      dependencies: z.array(uuid).max(30).default([]),
      nextReviewAt: iso.nullable().optional(),
    })
    .strict(),
  decision: z
    .object({ rationale: text.default(""), sourceExcerpt: text.default("") })
    .strict(),
  person: z
    .object({
      relationship: optionalText,
      birthday: dateOnly.optional(),
      interests: z.array(short).max(40).default([]),
      preferences: text.default(""),
    })
    .strict(),
  event: z
    .object({
      location: optionalText,
      budget: z.number().nonnegative().max(10000000).optional(),
      currency: z.string().length(3).default("USD"),
      halalRequired: z.boolean().default(false),
      avoidPrayerTimes: z.boolean().default(true),
    })
    .strict(),
  idea: z
    .object({
      budget: z.number().nonnegative().optional(),
      currency: z.string().length(3).default("USD"),
      preferenceConfirmed: z.boolean().default(false),
    })
    .strict(),
  subject: z
    .object({
      weeklyMinutes: z.number().int().min(0).max(10080).default(60),
      language: z.enum(["en", "ar", "ar-EG", "mixed"]).default("en"),
    })
    .strict(),
  lesson: z
    .object({
      problem: text.default(""),
      intuition: text.default(""),
      derivation: text.default(""),
      examples: text.default(""),
      questions: text.default(""),
      references: z.array(short).max(30).default([]),
      verified: z.boolean().default(false),
      order: z.number().int().nonnegative().default(0),
      estimatedMinutes: z.number().int().min(1).max(180).default(5),
      prerequisites: z.array(uuid).max(20).default([]),
      quiz: z
        .array(
          z
            .object({
              prompt: short.min(1),
              options: z.array(short.min(1)).min(2).max(6),
              correctOption: z.number().int().min(0).max(5),
              explanation: text.default(""),
              skill: short.default("Practice"),
            })
            .refine(
              (q) => q.correctOption < q.options.length,
              "Answer must refer to one of the options",
            ),
        )
        .max(10)
        .default([]),
      visual: z
        .object({
          type: z.enum(["steps", "bars"]),
          title: short,
          items: z
            .array(
              z.object({
                label: short,
                value: z.number().finite().optional(),
                detail: short.optional(),
              }),
            )
            .min(1)
            .max(12),
        })
        .optional(),
    })
    .strict(),
  learning_session: z
    .object({
      minutes: z.number().int().min(1).max(1440),
      mastery: z.number().min(0).max(100).default(0),
      nextAction: text.default(""),
    })
    .strict(),
  flashcard: z
    .object({
      answer: text.min(1),
      intervalDays: z.number().int().nonnegative().default(0),
      ease: z.number().min(1.3).max(3).default(2.5),
      repetitions: z.number().int().nonnegative().default(0),
      nextReviewAt: iso.optional(),
    })
    .strict(),
  assessment: z
    .object({
      score: z.number().min(0).max(100),
      weakAreas: z.array(short).default([]),
      feedback: text.default(""),
      answers: z.array(z.number().int().min(0).max(5)).max(10).optional(),
    })
    .strict(),
  worship_goal: z
    .object({
      target: z.number().positive().default(1),
      unit: short.default("times"),
      frequency: z.enum(["daily", "weekly", "monthly"]).default("daily"),
      trackingEnabled: z.boolean().default(false),
      surah: z.number().int().min(1).max(114).optional(),
      fromAyah: z.number().int().min(1).max(286).optional(),
      toAyah: z.number().int().min(1).max(286).optional(),
    })
    .strict(),
  worship_log: z
    .object({
      quantity: z.number().nonnegative().default(1),
      prayer: z.enum(["fajr", "dhuhr", "asr", "maghrib", "isha"]).optional(),
    })
    .strict(),
  islamic_content: z
    .object({
      arabic: text.default(""),
      translation: text.default(""),
      transliteration: text.default(""),
      sourceReference: short.min(1),
      sourceUrl: z.url().optional(),
      license: short.min(1),
      authenticity: short.default("Not independently verified"),
      reviewed: z.boolean().default(false),
      category: short.default("user collection"),
    })
    .strict(),
  bookmark: z
    .object({
      surah: z.number().int().min(1).max(114),
      ayah: z.number().int().min(1).max(286),
      reference: short.default(""),
    })
    .strict(),
  project: z
    .object({
      repository: z.url().optional(),
      architecture: text.default(""),
      nextAction: text.default(""),
      githubSyncEnabled: z.boolean().default(false),
      repositorySnapshot: z
        .object({
          fetchedAt: iso,
          branch: short,
          description: short,
          openIssues: z.number().int().nonnegative(),
          commits: z
            .array(z.object({ sha: short, message: short, url: z.url() }))
            .max(10),
          issues: z
            .array(
              z.object({
                number: z.number().int(),
                title: short,
                url: z.url(),
              }),
            )
            .max(20),
          pulls: z
            .array(
              z.object({
                number: z.number().int(),
                title: short,
                url: z.url(),
              }),
            )
            .max(20),
        })
        .optional(),
    })
    .strict(),
  project_session: z
    .object({
      completed: text.default(""),
      changed: text.default(""),
      decisions: text.default(""),
      blockers: text.default(""),
      branch: short.default(""),
      nextAction: text.min(1),
      minutes: z.number().int().nonnegative().default(0),
    })
    .strict(),
  milestone: z
    .object({
      successCriteria: text.default(""),
      progress: z.number().min(0).max(100).default(0),
    })
    .strict(),
  issue: z
    .object({
      severity: z.enum(["low", "medium", "high"]).default("medium"),
      nextAction: text.default(""),
    })
    .strict(),
};
export const recordInput = z
  .object({
    id: uuid.optional(),
    kind: z.enum(kinds),
    title: z.string().trim().min(1).max(300),
    content: text.default(""),
    classification: z.enum(classifications).default("personal"),
    status: z.enum(statuses).default("active"),
    source: short.default("manual"),
    eventAt: iso.nullable().default(null),
    dueAt: iso.nullable().default(null),
    parentId: uuid.nullable().default(null),
    data: z.record(z.string(), z.unknown()).default({}),
  })
  .strict()
  .transform((v, ctx) => {
    const parsed = dataSchemas[v.kind].extend({excluded:z.boolean().default(false)}).safeParse(v.data);
    if (!parsed.success) {
      for (const i of parsed.error.issues)
        ctx.addIssue({ ...i, path: ["data", ...i.path] });
      return z.NEVER;
    }
    if (v.kind === "action" && v.status === "active") v.status = "proposed";
    return { ...v, data: parsed.data, module: kindModule[v.kind] };
  });
export type RecordInput = z.input<typeof recordInput>;
export type LifeRecord = {
  id: string;
  owner_id: string;
  kind: Kind;
  module: Module;
  title: string;
  content: string;
  classification: (typeof classifications)[number];
  status: (typeof statuses)[number];
  source: string;
  event_at: string | null;
  due_at: string | null;
  parent_id: string | null;
  data: Record<string, any>;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};
export const prayerNames = [
  "fajr",
  "sunrise",
  "dhuhr",
  "asr",
  "maghrib",
  "isha",
] as const;
export const methods = [
  "MuslimWorldLeague",
  "Egyptian",
  "Karachi",
  "UmmAlQura",
  "Dubai",
  "MoonsightingCommittee",
  "NorthAmerica",
  "Kuwait",
  "Qatar",
  "Singapore",
  "Tehran",
  "Turkey",
] as const;
export const prayerSettingsSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone,
  method: z.enum(methods),
  madhab: z.enum(["shafi", "hanafi"]).default("shafi"),
  highLatitude: z.enum(["middle", "seventh", "angle"]).default("middle"),
  locationMode: z.enum(["manual", "device"]).default("manual"),
  locationLabel: short.default(""),
  locationUpdatedAt: iso.optional(),
  adjustments: z
    .object({
      fajr: z.number().int().min(-120).max(120).default(0),
      sunrise: z.number().int().min(-120).max(120).default(0),
      dhuhr: z.number().int().min(-120).max(120).default(0),
      asr: z.number().int().min(-120).max(120).default(0),
      maghrib: z.number().int().min(-120).max(120).default(0),
      isha: z.number().int().min(-120).max(120).default(0),
    })
    .default({ fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 }),
  overrides: z
    .array(
      z.object({
        date: dateOnly,
        prayer: z.enum(prayerNames),
        time: timeOnly,
        kind: z.enum(["adhan", "iqamah"]),
        mosque: short,
      }),
    )
    .max(2000)
    .default([]),
});
export type PrayerSettings = z.infer<typeof prayerSettingsSchema>;
export const reminderSchema = z
  .object({
    title: z.string().trim().min(1).max(180),
    body: z.string().max(1000).default(""),
    module: z.enum(modules).default("memory"),
    classification: z.enum(classifications).default("personal"),
    timezone,
    schedule: z.discriminatedUnion("type", [
      z.object({ type: z.literal("once"), at: iso }),
      z.object({
        type: z.literal("fixed"),
        time: timeOnly,
        start: dateOnly,
        days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
        end: dateOnly.optional(),
      }),
      z.object({
        type: z.literal("prayer"),
        start: dateOnly.optional(),
        end: dateOnly.optional(),
        prayer: z.enum(prayerNames),
        offsetMinutes: z.number().int().min(-180).max(180).default(0),
        days: z
          .array(z.number().int().min(1).max(7))
          .min(1)
          .default([1, 2, 3, 4, 5, 6, 7]),
      }),
      z.object({
        type: z.literal("event"),
        recordId: uuid,
        offsetMinutes: z.number().int().min(-10080).max(10080).default(0),
      }),
      z.object({
        type: z.literal("interval"),
        everyMinutes: z.number().int().min(30).max(720),
        fromTime: timeOnly,
        toTime: timeOnly,
        start: dateOnly,
        end: dateOnly.optional(),
        days: z
          .array(z.number().int().min(1).max(7))
          .min(1)
          .max(7)
          .default([1, 2, 3, 4, 5, 6, 7]),
      }),
    ]),
    enabled: z.boolean().default(true),
    priority: z.enum(["gentle", "normal", "important"]).default("gentle"),
    channels: z
      .array(z.enum(["android", "dashboard"]))
      .min(1)
      .default(["android", "dashboard"]),
  })
  .strict();
export type ReminderInput = z.infer<typeof reminderSchema>;
export const preferencesSchema = z
  .object({
    language: z.enum(["en", "ar", "ar-EG"]).default("en"),
    theme: z.enum(["system", "light", "dark"]).default("system"),
    timezone: timezone.default("America/New_York"),
    quietStart: timeOnly.default("22:00"),
    quietEnd: timeOnly.default("07:00"),
    dailyNotificationLimit: z.number().int().min(0).max(50).default(6),
    aiClassifications: z.array(z.enum(classifications)).default([]),
    automaticAnalysis: z.boolean().default(true),
    calendarSync: z.boolean().default(false),
  watchPreview: z.boolean().default(false),
    companionMemory: z.boolean().default(true),
    proactiveBriefing: z.boolean().default(true),
    autoOrganizeImports: z.boolean().default(true),
    backgroundCompanion: z.boolean().default(true),
    aiModules: z.array(z.enum(modules)).default(['memory','meetings','projects','assistant']),
    todayModules: z.array(z.enum(modules)).default(['memory','meetings','projects','assistant']),
  })
  .strict();
export const reportSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    modules: z
      .array(z.enum(modules))
      .min(1)
      .default(['memory','meetings','projects','assistant']),
    period: z
      .enum(["daily", "weekly", "monthly", "quarterly", "annual", "custom"])
      .default("weekly"),
    from: iso.optional(),
    to: iso.optional(),
    statuses: z.array(z.enum(statuses)).default([]),
    classifications: z
      .array(z.enum(classifications))
      .default(["personal", "family", "professional", "religious"]),
    groupBy: z.enum(["module", "kind", "day", "status"]).default("module"),
    compare: z.boolean().default(true),
    fields: z
      .array(
        z.enum([
          "title",
          "kind",
          "module",
          "status",
          "event_at",
          "due_at",
          "created_at",
          "minutes",
          "progress",
        ]),
      )
      .min(1)
      .default(["title", "module", "status", "created_at"]),
    visualization: z.enum(["bar", "line", "table"]).default("bar"),
    aiEnhanced: z.boolean().default(false),
  })
  .strict()
  .refine(
    (v) => v.period !== "custom" || (v.from && v.to && v.from < v.to),
    "Custom reports require a valid from/to range",
  );
export type ReportSpec = z.infer<typeof reportSchema>;
export function wearableText(text: string, max = 180) {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}
export function reviewCard(
  data: z.infer<typeof dataSchemas.flashcard>,
  quality: number,
  now = new Date(),
) {
  const q = Math.max(0, Math.min(5, quality));
  const reps = q < 3 ? 0 : data.repetitions + 1;
  const interval =
    q < 3
      ? 1
      : reps === 1
        ? 1
        : reps === 2
          ? 6
          : Math.round(data.intervalDays * data.ease);
  return {
    ...data,
    intervalDays: interval,
    repetitions: reps,
    ease: Math.max(1.3, data.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)),
    nextReviewAt: new Date(now.getTime() + interval * 86400000).toISOString(),
  };
}
