import type { Kind, Module } from "./index.js";
export type Field = {
  key: string;
  label: string;
  type:
    | "text"
    | "long"
    | "number"
    | "list"
    | "boolean"
    | "date"
    | "datetime"
    | "select"
    | "url";
  options?: string[];
  required?: boolean;
  hint?: string;
};
export const moduleLabels: Record<Module, string> = {
  memory: "Memory & commitments",
  meetings: "Meetings",
  family: "Family & relationships",
  academy: "Personal academy",
  worship: "Islamic companion",
  projects: "Projects",
  assistant: "Assistant",
};
export const kindLabels: Record<Kind, string> = {
  memory: "Memory",
  task: "Commitment",
  meeting: "Meeting",
  briefing: "Meeting briefing",
  action: "Meeting action",
  decision: "Decision",
  person: "Family profile",
  event: "Family activity",
  idea: "Experience idea",
  subject: "Learning subject",
  lesson: "Lesson",
  learning_session: "Learning session",
  flashcard: "Flashcard",
  assessment: "Assessment",
  worship_goal: "Worship goal",
  worship_log: "Worship entry",
  islamic_content: "Sourced content",
  bookmark: "Quran bookmark",
  project: "Project",
  project_session: "Development session",
  milestone: "Milestone",
  issue: "Issue or blocker",
};
export const fields: Record<Kind, Field[]> = {
  briefing: [
    { key: "script", label: "Teleprompter script", type: "long" },
    { key: "talkingPoints", label: "Talking points", type: "list" },
    { key: "targetMinutes", label: "Speaking time (minutes)", type: "number" },
    { key: "references", label: "Sources", type: "list" },
  ],
  memory: [
    {
      key: "category",
      label: "Category",
      type: "select",
      options: [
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
      ],
    },
    {
      key: "verification",
      label: "Verification",
      type: "select",
      options: ["unverified", "inferred", "confirmed"],
    },
    {
      key: "entities",
      label: "People, projects and topics",
      type: "list",
      hint: "Separate names with commas",
    },
    { key: "expiresAt", label: "Expiration", type: "datetime" },
  ],
  task: [
    { key: "owner", label: "Responsible person", type: "text" },
    { key: "deliverable", label: "Specific deliverable", type: "text" },
    { key: "successCriteria", label: "Success criteria", type: "long" },
    { key: "nextReviewAt", label: "Next review", type: "datetime" },
    {
      key: "recurrence",
      label: "Repeat",
      type: "select",
      options: ["none", "daily", "weekly", "monthly"],
    },
  ],
  meeting: [
    { key: "agenda", label: "Agenda", type: "long" },
    { key: "participants", label: "Participants", type: "list" },
    { key: "summary", label: "Existing meeting summary", type: "long" },
    { key: "location", label: "Location", type: "text" },
  ],
  action: [
    {
      key: "owner",
      label: "Responsible person",
      type: "text",
      hint: "Leave blank if the source does not say",
    },
    { key: "deliverable", label: "Specific deliverable", type: "text" },
    { key: "successCriteria", label: "Success criteria", type: "long" },
    { key: "sourceExcerpt", label: "Source excerpt", type: "long" },
    { key: "sourceLine", label: "Transcript line", type: "number" },
    { key: "nextReviewAt", label: "Next review", type: "datetime" },
  ],
  decision: [
    { key: "rationale", label: "Reasoning", type: "long" },
    { key: "sourceExcerpt", label: "Source excerpt", type: "long" },
  ],
  person: [
    { key: "relationship", label: "Relationship", type: "text" },
    { key: "birthday", label: "Birthday", type: "date" },
    { key: "interests", label: "Shared interests", type: "list" },
    {
      key: "preferences",
      label: "Intentionally shared preferences",
      type: "long",
    },
  ],
  event: [
    { key: "location", label: "Location", type: "text" },
    { key: "budget", label: "Budget", type: "number" },
    { key: "currency", label: "Currency", type: "text" },
    { key: "halalRequired", label: "Halal options required", type: "boolean" },
    { key: "avoidPrayerTimes", label: "Plan around prayers", type: "boolean" },
  ],
  idea: [
    { key: "budget", label: "Budget", type: "number" },
    { key: "currency", label: "Currency", type: "text" },
    {
      key: "preferenceConfirmed",
      label: "Based on a confirmed preference",
      type: "boolean",
    },
  ],
  subject: [
    {
      key: "weeklyMinutes",
      label: "Weekly learning goal (minutes)",
      type: "number",
    },
    {
      key: "language",
      label: "Lesson language",
      type: "select",
      options: ["en", "ar", "ar-EG", "mixed"],
    },
  ],
  lesson: [
    { key: "problem", label: "Start with the problem", type: "long" },
    { key: "intuition", label: "Build the intuition", type: "long" },
    { key: "derivation", label: "Step-by-step derivation", type: "long" },
    { key: "examples", label: "Practical examples", type: "long" },
    { key: "questions", label: "Comprehension questions", type: "long" },
    { key: "references", label: "Source references", type: "list" },
    { key: "verified", label: "Sources reviewed", type: "boolean" },
    { key: "order", label: "Order in learning path", type: "number" },
  ],
  learning_session: [
    {
      key: "minutes",
      label: "Time spent (minutes)",
      type: "number",
      required: true,
    },
    { key: "mastery", label: "Mastery (0–100)", type: "number" },
    { key: "nextAction", label: "Resume with", type: "long" },
  ],
  flashcard: [{ key: "answer", label: "Answer", type: "long", required: true }],
  assessment: [
    { key: "score", label: "Score (0–100)", type: "number", required: true },
    { key: "weakAreas", label: "Areas to revisit", type: "list" },
    { key: "feedback", label: "Feedback", type: "long" },
  ],
  worship_goal: [
    { key: "target", label: "Personal target", type: "number" },
    { key: "unit", label: "Unit", type: "text" },
    {
      key: "frequency",
      label: "Frequency",
      type: "select",
      options: ["daily", "weekly", "monthly"],
    },
    {
      key: "trackingEnabled",
      label: "Enable optional progress tracking",
      type: "boolean",
    },
  ],
  worship_log: [
    { key: "quantity", label: "Quantity", type: "number" },
    {
      key: "prayer",
      label: "Prayer (optional)",
      type: "select",
      options: ["", "fajr", "dhuhr", "asr", "maghrib", "isha"],
    },
  ],
  islamic_content: [
    { key: "arabic", label: "Original Arabic from your source", type: "long" },
    { key: "translation", label: "Sourced translation", type: "long" },
    { key: "transliteration", label: "Transliteration", type: "long" },
    {
      key: "sourceReference",
      label: "Source reference",
      type: "text",
      required: true,
    },
    { key: "sourceUrl", label: "Source link", type: "url" },
    {
      key: "license",
      label: "License or permission",
      type: "text",
      required: true,
    },
    {
      key: "authenticity",
      label: "Authenticity information from source",
      type: "text",
    },
    { key: "reviewed", label: "Provenance reviewed by me", type: "boolean" },
    { key: "category", label: "Category", type: "text" },
  ],
  bookmark: [
    { key: "surah", label: "Surah number", type: "number", required: true },
    { key: "ayah", label: "Ayah number", type: "number", required: true },
    { key: "reference", label: "Edition or reference", type: "text" },
  ],
  project: [
    { key: "repository", label: "Repository URL", type: "url" },
    {
      key: "githubSyncEnabled",
      label: "Gather read-only GitHub updates automatically",
      type: "boolean",
    },
    { key: "architecture", label: "Architecture notes", type: "long" },
    { key: "nextAction", label: "Exact next action", type: "long" },
  ],
  project_session: [
    { key: "completed", label: "Completed this session", type: "long" },
    { key: "changed", label: "What changed", type: "long" },
    { key: "decisions", label: "Decisions made", type: "long" },
    { key: "blockers", label: "Remaining blockers", type: "long" },
    { key: "branch", label: "Branch or repository reference", type: "text" },
    {
      key: "nextAction",
      label: "Exact next action",
      type: "long",
      required: true,
    },
    { key: "minutes", label: "Time spent (minutes)", type: "number" },
  ],
  milestone: [
    { key: "successCriteria", label: "Success criteria", type: "long" },
    { key: "progress", label: "Progress (0–100)", type: "number" },
  ],
  issue: [
    {
      key: "severity",
      label: "Severity",
      type: "select",
      options: ["low", "medium", "high"],
    },
    { key: "nextAction", label: "Next action", type: "long" },
  ],
};
