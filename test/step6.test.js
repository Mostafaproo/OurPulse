// Step 6 without Slack or a database: days, streaks, participation, blockers, the weekly timing, and how things look
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, weekdayOf, shortDayLabel } from "../src/Utils/day.js";
import { workdaysBetween, streakOf, participation, percent } from "../src/Modules/Stats/stats.js";
import { isNothing, blockersOf, openBlockers } from "../src/Utils/blockers.js";
import { weeklyState, describeWeekly, isPastReportTime } from "../src/Modules/Weekly/weekly.schedule.js";
import { buildWeeklyReport } from "../src/Modules/Weekly/weekly.views.js";
import { buildHistoryModal, HISTORY_ACTIONS, PAGE_SIZE } from "../src/Modules/History/history.views.js";
import { buildReport } from "../src/Modules/Reports/report.views.js";
import { standupBlocks } from "../src/Modules/Standup/standup.views.js";
import { buildReminderMessage, OFF_TODAY_ACTION, NOT_OFF_ACTION } from "../src/Modules/Reminders/reminder.views.js";
import { buildHome, buildTeamSettingsModal, readTeamSettings } from "../src/Modules/Settings/settings.views.js";
import { DEFAULT_QUESTIONS, DEFAULT_SCHEDULE, DEFAULT_REPORT, DEFAULT_WEEKLY } from "../src/config/defaults.js";

const SUN_TO_THU = [0, 1, 2, 3, 4];
const set = (...days) => new Set(days);
const cairo = (date, time) => new Date(`${date}T${time}:00+02:00`);

const team = {
  _id: "665f00000000000000000001",
  key: "frontend",
  name: "Frontend",
  channelId: "C0FRONT",
  timezone: "Africa/Cairo",
  questions: DEFAULT_QUESTIONS.map((q) => ({ optional: false, highlight: false, ...q })),
  members: ["U1", "U2", "U3"],
  leads: ["U1"],
  schedule: { ...DEFAULT_SCHEDULE, days: [...DEFAULT_SCHEDULE.days] },
  report: { ...DEFAULT_REPORT },
  weekly: { ...DEFAULT_WEEKLY },
};
const standup = (userId, day, blockers = "") => ({
  userId,
  day,
  answers: [
    { questionKey: "yesterday", question: "What did you do yesterday?", text: "Login page" },
    { questionKey: "today", question: "What will you do today?", text: "Profile page" },
    { questionKey: "blockers", question: "Is anything blocking you?", text: blockers },
  ],
});
const textOf = (blocks) => blocks.flatMap((b) => [b.text?.text, ...(b.elements ?? []).map((e) => e.text?.text ?? e.text)]).join("\n");
const profiles = new Map(["U1", "U2", "U3"].map((id, i) => [id, { name: ["Mona", "Omar", "Sara"][i] }]));

// --- The math ---

test("days: addDays crosses months and years, weekdayOf, short labels", () => {
  assert.equal(addDays("2026-11-30", 1), "2026-12-01");
  assert.equal(addDays("2026-01-01", -1), "2025-12-31");
  assert.equal(weekdayOf("2026-11-16"), 1); // Monday
  assert.equal(shortDayLabel("2026-11-16"), "Nov 16");
});

test("workdaysBetween: only the team's workdays, oldest first", () => {
  // Friday 13 → Thursday 19: Friday and Saturday aren't workdays
  assert.deepEqual(workdaysBetween("2026-11-13", "2026-11-19", SUN_TO_THU), [
    "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19",
  ]);
  assert.deepEqual(workdaysBetween("2026-11-13", "2026-11-14", SUN_TO_THU), []);
});

test("streak: back over workdays; today counts once written; a day off is skipped; a missed day stops it", () => {
  const today = "2026-11-19"; // Thursday
  const streak = (wrote, off = set()) => streakOf({ today, workdays: SUN_TO_THU, wrote, off });

  assert.equal(streak(set("2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18")), 4); // today not written yet: no break
  // Written today too, and the weekend in between doesn't break it: last Thursday counts
  assert.equal(streak(set("2026-11-12", "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", today)), 6);
  assert.equal(streak(set("2026-11-15", "2026-11-16", "2026-11-18"), set("2026-11-17")), 3); // off Tuesday: skipped
  assert.equal(streak(set("2026-11-15", "2026-11-16", "2026-11-18")), 1); // missed Tuesday: stops
  assert.equal(streakOf({ today, workdays: [], wrote: set(today), off: set() }), 0);
});

test("participation: a day off isn't expected; today only with countToday or once written; percent", () => {
  const days = workdaysBetween("2026-11-15", "2026-11-19", SUN_TO_THU);
  const args = { days, wrote: set("2026-11-15", "2026-11-16"), off: set("2026-11-17"), today: "2026-11-19" };
  assert.deepEqual(participation(args), { wrote: 2, expected: 3, off: 1 });
  assert.deepEqual(participation({ ...args, countToday: true }), { wrote: 2, expected: 4, off: 1 });
  assert.equal(percent(2, 3), 67);
  assert.equal(percent(0, 0), null);
});

// --- Blockers ---

test("isNothing: empty, No, None, -, مفيش (any case, end punctuation) mean nothing is blocking", () => {
  for (const text of ["", "  ", "No", "no.", "NONE!", "-", "Nothing 👍", "مفيش", "لا", "N/A"]) assert.equal(isNothing(text), true, text);
  for (const text of ["Waiting for the API", "no access to the server", "مستني الـ API"]) assert.equal(isNothing(text), false, text);
});

test("openBlockers: the latest standup decides; since = the start of the unbroken run; oldest first", () => {
  const open = openBlockers(team, [
    standup("U1", "2026-11-16", "waiting for the keys"),
    standup("U1", "2026-11-17", "still waiting"),
    standup("U1", "2026-11-18", "still waiting for the keys"),
    standup("U2", "2026-11-16", "need the design"),
    standup("U2", "2026-11-17", "No"), // closed by "No"
    standup("U3", "2026-11-15", "blocked A"),
    standup("U3", "2026-11-16", "none"),
    standup("U3", "2026-11-18", "blocked B"), // a new one
  ]);
  assert.deepEqual(open.map((b) => [b.userId, b.since, b.standups]), [["U1", "2026-11-16", 3], ["U3", "2026-11-18", 1]]);
  assert.equal(open[0].text, "still waiting for the keys");
  assert.equal(blockersOf(standup("U2", "2026-11-17", "No"), new Set(["blockers"])).length, 0);
});

// --- Weekly timing ---

test("weekly summary: due on its day, from its time, for two hours; old teams get the default", () => {
  assert.equal(weeklyState(team, cairo("2026-11-19", "14:59")).due, false);
  assert.equal(weeklyState(team, cairo("2026-11-19", "15:00")).due, true);
  assert.equal(weeklyState(team, cairo("2026-11-19", "16:59")).due, true);
  assert.equal(weeklyState(team, cairo("2026-11-19", "17:00")).due, false);
  assert.equal(weeklyState(team, cairo("2026-11-18", "15:00")).due, false); // Wednesday
  assert.equal(weeklyState({ timezone: "Africa/Cairo" }, cairo("2026-11-19", "15:00")).due, true);
  assert.equal(weeklyState({ ...team, weekly: { ...DEFAULT_WEEKLY, enabled: false } }, cairo("2026-11-19", "15:00")).due, false);

  assert.equal(describeWeekly(DEFAULT_WEEKLY), "Weekly summary on Thursday at 15:00");
  assert.equal(describeWeekly({ ...DEFAULT_WEEKLY, enabled: false }), "Weekly summary off");
  assert.equal(isPastReportTime(team, cairo("2026-11-19", "11:59")), false);
  assert.equal(isPastReportTime(team, cairo("2026-11-19", "12:00")), true);
});

// --- How things look ---

test("standup message and report: ⚠️ and 'Needs help' only for real blockers, and people off are counted apart", () => {
  const quiet = standupBlocks({ team, standup: standup("U1", "2026-11-16", "No"), author: { name: "Mona" } });
  assert.doesNotMatch(textOf(quiet), /⚠️/);
  assert.match(textOf(quiet), /Is anything blocking you\?\*\nNo/); // still shown, just not as a warning

  const report = buildReport({
    team,
    day: "2026-11-16",
    standups: [standup("U1", "2026-11-16", "None")],
    profiles,
    details: "none",
    off: new Set(["U2"]),
  });
  const text = textOf(report.blocks);
  assert.equal(report.text, "📋 Frontend standup: 1 of 2 posted"); // U2 is off: not counted
  assert.match(text, /\*1\* of \*2\* posted · 🏖️ 1 off/);
  assert.match(text, /⏳ Still missing:\* Sara/);
  assert.match(text, /🏖️ Off today:\* Omar/);
  assert.doesNotMatch(text, /Needs help/);
});

test("the reminder message has a 🏖️ Off today button after Write standup", () => {
  const message = buildReminderMessage({ team, day: "2026-11-16", kind: "first" });
  const buttons = message.blocks.at(-1).elements;
  assert.deepEqual(buttons.map((b) => b.action_id), ["ourpulse_open_standup", OFF_TODAY_ACTION]);
  assert.equal(buttons[1].value, team._id);
});

test("home: streak and last 7 days per team, an off day, and one shared Off / Not off button", () => {
  const stats = { streak: 5, last7: { wrote: 4, expected: 5, off: 0 } };
  const home = (extra) => buildHome({ myTeams: [team], wroteTeamIds: new Set(), manageable: [], isAdmin: false, canJoin: false, myStats: new Map([[team._id, stats]]), ...extra });
  const buttons = (view) => view.blocks.flatMap((b) => b.elements ?? []).filter((e) => e.type === "button").map((b) => b.action_id);

  const working = home({ canTakeOff: true });
  assert.match(textOf(working.blocks), /\*Frontend\* · ⏳ Not posted yet today\n🔥 5-day streak · last 7 days: 4 of 5/);
  assert.deepEqual(buttons(working), [OFF_TODAY_ACTION]);

  const off = home({ offToday: true, canTakeOff: true });
  assert.match(textOf(off.blocks), /\*Frontend\* · 🏖️ Off today/);
  assert.deepEqual(buttons(off), [NOT_OFF_ACTION]);

  assert.deepEqual(buttons(home({})), []); // not a workday (canTakeOff false): no Off button
});

test("home for managers: the team's last 7 days, open blockers and the weekly summary on its card", () => {
  const view = buildHome({
    myTeams: [],
    wroteTeamIds: new Set(),
    manageable: [team],
    isAdmin: false,
    canJoin: false,
    teamWeeks: new Map([[team._id, { rate: 88, open: [{ userId: "U2" }] }]]),
  });
  const text = textOf(view.blocks);
  assert.match(text, /📈 Last 7 days: 88% posted · 🚧 1 open blocker\n/);
  assert.match(text, /📊 Weekly summary on Thursday at 15:00/);
});

test("settings: the weekly section starts with the team's values, and reading it gives dotted fields", () => {
  const view = buildTeamSettingsModal({ ...team, weekly: { enabled: true, day: 3, time: "16:30" } });
  const block = (id) => view.blocks.find((b) => b.block_id === id).element;
  assert.equal(block("weekly_on").initial_options[0].value, "on");
  assert.equal(block("weekly_day").initial_option.value, "3");
  assert.equal(block("weekly_hour").initial_option.value, "16");
  assert.equal(block("weekly_minute").initial_option.value, "30");

  const values = (extra) => ({
    private_metadata: "{}",
    state: {
      values: Object.fromEntries(
        Object.entries({
          name: { value: "Web" },
          days: { selected_options: [{ value: "1" }] },
          report_mode: { selected_option: { value: "summary" } },
          report_style: { selected_option: { value: "thread" } },
          follow_up: { selected_option: { value: "60" } },
          ...extra,
        }).map(([blockId, value]) => [blockId, { value }]),
      ),
    },
  });
  const { fields } = readTeamSettings(
    values({ weekly_day: { selected_option: { value: "0" } }, weekly_hour: { selected_option: { value: "09" } }, weekly_minute: { selected_option: { value: "15" } } }),
  );
  assert.equal(fields["weekly.enabled"], false); // the checkbox wasn't ticked
  assert.equal(fields["weekly.day"], 0);
  assert.equal(fields["weekly.time"], "09:15");

  // A form opened before step 6 has no weekly fields: nothing about weekly is saved (it isn't switched off)
  const old = readTeamSettings(values({})).fields;
  assert.equal(Object.keys(old).some((key) => key.startsWith("weekly.")), false);
});

test("history modal: the filters keep their values, pages have Newer/Older, and it stays under 100 blocks", () => {
  const bigTeam = { ...team, questions: Array.from({ length: 10 }, (_, i) => ({ key: `q${i}`, label: `Question ${i}` })) };
  const standups = Array.from({ length: PAGE_SIZE }, (_, i) => ({
    userId: "U1",
    day: addDays("2026-11-16", -i),
    answers: bigTeam.questions.map((q) => ({ questionKey: q.key, question: q.label, text: "x".repeat(400) })),
  }));
  const filters = { teamId: team._id, userId: "U1", from: "2026-11-01", to: "2026-11-16", page: 1 };
  const view = buildHistoryModal({
    teams: [team],
    team: bigTeam,
    people: [{ id: "U1", name: "Mona" }],
    filters,
    standups,
    total: 25,
    hasMore: true,
    profiles,
  });

  assert.ok(view.blocks.length <= 100, `got ${view.blocks.length} blocks`);
  assert.equal(view.title.text, "Standup history");
  assert.deepEqual(JSON.parse(view.private_metadata), filters);
  const [teamSelect, personSelect, from, to] = view.blocks[0].elements;
  assert.equal(teamSelect.initial_option.value, team._id);
  assert.equal(personSelect.initial_option.text.text, "Mona");
  assert.deepEqual([from.initial_date, to.initial_date], ["2026-11-01", "2026-11-16"]);
  assert.match(view.blocks[1].elements[0].text, /showing \*11–20\* of \*25\*/);
  assert.ok(view.blocks.filter((b) => b.type === "section").every((b) => b.text.text.length <= 3000));

  const pages = view.blocks.at(-1).elements;
  assert.deepEqual(pages.map((b) => [b.action_id, b.value]), [[HISTORY_ACTIONS.newer, "0"], [HISTORY_ACTIONS.older, "2"]]);
});

test("weekly summary message: the team rate, each person, days off, and the open blockers", () => {
  const message = buildWeeklyReport({
    team,
    profiles,
    summary: {
      from: "2026-11-13",
      to: "2026-11-19",
      days: workdaysBetween("2026-11-13", "2026-11-19", SUN_TO_THU),
      people: [
        { userId: "U1", wrote: 5, expected: 5, off: 0 },
        { userId: "U2", wrote: 3, expected: 4, off: 1 },
        { userId: "U3", wrote: 0, expected: 0, off: 5 },
      ],
      wrote: 8,
      expected: 9,
      rate: 89,
      raised: 2,
      open: [{ userId: "U2", text: "waiting for QA", since: "2026-11-18", standups: 2 }],
    },
  });
  const text = textOf(message.blocks);
  assert.equal(message.text, "📊 Frontend weekly summary: 8 of 9 standups posted");
  assert.match(text, /Nov 13 – Nov 19 · 5 workdays/);
  assert.match(text, /\*📈 8 of 9 standups posted \(89%\)\*/);
  assert.match(text, /• \*Mona\*: 5\/5 ✅\n• \*Omar\*: 3\/4 · 🏖️ 1 day off\n• \*Sara\*: 🏖️ off all week/);
  assert.match(text, /2 standups with a blocker this week · 1 still open\n• \*Omar\*: waiting for QA _\(since Nov 18 · 2 standups\)_/);
});
