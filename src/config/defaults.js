// الإعدادات الافتراضية: التيمات والأسئلة والمواعيد اللي بتتعمل أول مرة (npm run seed).
// بعد كده كل تيم بيتعدل لوحده (الخطوة 5: من Slack نفسه)

// مواعيد التذكير لأي تيم جديد (بتوقيت التيم)
export const DEFAULT_SCHEDULE = Object.freeze({
  enabled: true,
  days: Object.freeze([0, 1, 2, 3, 4]), // الأحد للخميس (0 = الأحد، زي Date.getDay())
  time: "10:00", // التذكير الأول
  followUpAfterMinutes: 60, // التذكير التاني بعد قد إيه (0 = مفيش تذكير تاني)
});

// الملخص اليومي لأي تيم جديد (الخطوة 4)
export const DEFAULT_REPORT = Object.freeze({
  enabled: true,
  // summary = الطوابير تتجمع وتتنشر مرة واحدة في الميعاد. async = كل طابور يتنشر أول ما يخلص (الخطوة 2)
  mode: "summary",
  time: "12:00", // بعد التذكير الأول (10:00) والتاني (11:00)
  // thread = رسالة ملخص والطوابير ردود تحتها. byPerson = كل واحد وإجاباته. byQuestion = كل سؤال وإجابات الكل
  style: "thread",
});

// الأسئلة لأي تيم جديد (من الـ seed، أو من "New team" في Slack)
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
