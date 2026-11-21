// Default settings: the teams, questions and times created the first time (npm run seed).
// After that, each team is edited on its own (step 5: from Slack itself)

// Reminder times for any new team (in the team's timezone)
export const DEFAULT_SCHEDULE = Object.freeze({
  enabled: true,
  days: Object.freeze([0, 1, 2, 3, 4]), // Sunday to Thursday (0 = Sunday, like Date.getDay())
  time: "10:00", // first reminder
  followUpAfterMinutes: 60, // minutes until the second reminder (0 = no second reminder)
});

// Daily report for any new team (step 4)
export const DEFAULT_REPORT = Object.freeze({
  enabled: true,
  // summary = standups are collected and posted once, at the report time. async = each standup is posted as soon as it's done (step 2)
  mode: "summary",
  time: "12:00", // after the first reminder (10:00) and the second (11:00)
  // thread = a report message with the standups as replies under it. byPerson = each person and their answers. byQuestion = each question and everyone's answers
  style: "thread",
});

// Weekly summary for any new team (step 6): the last 7 days, posted in the team channel
export const DEFAULT_WEEKLY = Object.freeze({
  enabled: true,
  day: 4, // Thursday (the last workday of a Sunday-to-Thursday week)
  time: "15:00",
});

// Questions for any new team (from the seed, or from "New team" in Slack)
export const DEFAULT_QUESTIONS = [
  {
    key: "yesterday",
    label: "What did you do yesterday?",
    placeholder: "e.g. Finished the login task and reviewed the upload PR",
  },
  {
    key: "today",
    label: "What will you do today?",
    placeholder: "e.g. Start working on the profile page",
  },
  {
    key: "blockers",
    label: "Is anything blocking you?",
    placeholder: "Waiting on someone? Stuck on something? Leave it empty if not",
    optional: true,
    highlight: true,
  },
];

export const DEFAULT_TEAMS = [
  { key: "testing", name: "Testing", questions: DEFAULT_QUESTIONS },
  { key: "frontend", name: "Frontend", questions: DEFAULT_QUESTIONS },
  { key: "backend", name: "Backend", questions: DEFAULT_QUESTIONS },
];
