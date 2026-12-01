// What a new team starts with. After that, each team is edited from the Home tab

export const DEFAULT_SCHEDULE = Object.freeze({
  enabled: true,
  days: Object.freeze([0, 1, 2, 3, 4]), // Sunday to Thursday (0 = Sunday, like Date.getDay())
  time: "10:00",
  followUpAfterMinutes: 60, // 0 = no second reminder
});

export const DEFAULT_REPORT = Object.freeze({
  enabled: true,
  mode: "summary", // summary: post everything at the report time. async: post each standup right away
  time: "12:00",
  style: "thread", // thread | byPerson | byQuestion
});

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
