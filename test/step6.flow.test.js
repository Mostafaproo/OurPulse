// Step 6 end to end on a real MongoDB (a temporary database, dropped at the end), a fake Slack and a fake clock:
// days off, history, blockers, the weekly summary and the numbers on Home. Needs MongoDB running on 127.0.0.1:27017
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import TeamModel from "../src/Database/Models/team.model.js";
import StandupModel from "../src/Database/Models/standup.model.js";
import ReminderModel from "../src/Database/Models/reminder.model.js";
import ReportModel from "../src/Database/Models/report.model.js";
import TimeOffModel from "../src/Database/Models/timeOff.model.js";
import WeeklyReportModel from "../src/Database/Models/weeklyReport.model.js";
import { DEFAULT_TEAMS } from "../src/config/defaults.js";
import { seedTeams, findTeamByKey, deleteTeamWithData } from "../src/Modules/Teams/team.service.js";
import { saveTodayStandup } from "../src/Modules/Standup/standup.service.js";
import { onStandupSubmit } from "../src/Modules/Standup/standup.controller.js";
import { buildStandupModal } from "../src/Modules/Standup/standup.views.js";
import { runReminderTick, remindNow } from "../src/Modules/Reminders/reminder.controller.js";
import { NOT_OFF_ACTION } from "../src/Modules/Reminders/reminder.views.js";
import { runReportTick } from "../src/Modules/Reports/report.controller.js";
import { onOffTodayClick, onNotOffClick } from "../src/Modules/TimeOff/timeoff.controller.js";
import { markOff } from "../src/Modules/TimeOff/timeoff.service.js";
import { openHistory, onHistoryAction } from "../src/Modules/History/history.controller.js";
import { HISTORY_ACTIONS } from "../src/Modules/History/history.views.js";
import { showBlockers } from "../src/Modules/Blockers/blocker.controller.js";
import { runWeeklyTick, weeklyNow } from "../src/Modules/Weekly/weekly.controller.js";
import { publishHome } from "../src/Modules/Settings/settings.controller.js";
import { addDays, dayIn } from "../src/Utils/day.js";

const TEST_DB = "mongodb://127.0.0.1:27017/ourpulse_test_step6";
const cairo = (date, time) => new Date(`${date}T${time}:00+02:00`);
const MONDAY = "2026-11-16";
const THURSDAY = "2026-11-19";
const [ALICE, BOB, CAROL, ADMIN, OUTSIDER] = ["U0ALICE", "U0BOB", "U0CAROL", "U0ADMIN", "U0OUT"];
const logger = { info() {}, warn() {}, error() {} };
const ack = async () => {};
const TODAY = () => dayIn("Africa/Cairo"); // the real today, for the handlers that use the real clock

before(async () => {
  await mongoose.connect(TEST_DB, { serverSelectionTimeoutMS: 3000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([TeamModel, StandupModel, ReminderModel, ReportModel, TimeOffModel, WeeklyReportModel].map((m) => m.init()));
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

let frontend;
beforeEach(async () => {
  await Promise.all([TeamModel, StandupModel, ReminderModel, ReportModel, TimeOffModel, WeeklyReportModel].map((m) => m.deleteMany({})));
  await seedTeams(DEFAULT_TEAMS);
  await TeamModel.updateOne({ key: "frontend" }, { $set: { members: [ALICE, BOB, CAROL], leads: [BOB], channelId: "C0FRONT" } });
  frontend = await findTeamByKey("frontend");
});

/** A fake Slack that records every call. Only ADMIN is a workspace admin; names are the user IDs */
function fakeClient() {
  const calls = [];
  let ts = 1;
  const record = (method, fn) => async (args) => {
    calls.push({ method, args });
    return fn(args);
  };
  const of = (method) => calls.filter((c) => c.method === method).map((c) => c.args);
  return {
    calls,
    posts: () => of("chat.postMessage"),
    dms: () => of("chat.postMessage").filter((a) => a.channel.startsWith("U")),
    updates: () => of("chat.update"),
    opened: () => of("views.open").map((a) => a.view),
    viewUpdates: () => of("views.update"),
    published: () => of("views.publish"),
    chat: {
      postMessage: record("chat.postMessage", (args) => ({
        ok: true,
        channel: args.channel.startsWith("U") ? `D${args.channel}` : args.channel,
        ts: `1763300000.${String(ts++).padStart(6, "0")}`,
      })),
      update: record("chat.update", () => ({ ok: true })),
    },
    views: {
      open: record("views.open", () => ({ ok: true, view: { id: "V1" } })),
      update: record("views.update", () => ({ ok: true })),
      publish: record("views.publish", () => ({ ok: true })),
    },
    users: {
      info: record("users.info", ({ user }) => ({
        ok: true,
        user: { id: user, real_name: user, is_admin: user === ADMIN, profile: { display_name: user } },
      })),
    },
  };
}

const textOf = (blocks = []) =>
  blocks.flatMap((b) => [b.text?.text, ...(b.elements ?? []).map((e) => e.text?.text ?? e.text)]).filter(Boolean).join("\n");
const buttonsOf = (view) => view.blocks.flatMap((b) => [...(b.elements ?? []), ...(b.accessory ? [b.accessory] : [])]).map((e) => e.action_id);
const answers = (blockers = "") => [
  { questionKey: "yesterday", question: "What did you do yesterday?", text: "Login page" },
  { questionKey: "today", question: "What will you do today?", text: "Profile page" },
  { questionKey: "blockers", question: "Is anything blocking you?", text: blockers },
];
const writeOn = (userId, day, blockers = "", team = frontend) => StandupModel.create({ team: team._id, userId, day, answers: answers(blockers) });
const click = (handler, client, userId, value, now) =>
  handler({ ack, body: { user: { id: userId } }, action: { value }, client, logger, now });

// --- 🏖️ Off today ---

test("🏖️ Off today from the reminder: the message changes, no follow-up, and the report and Home say off", async () => {
  const client = fakeClient();
  assert.equal(await runReminderTick({ client, logger, now: cairo(MONDAY, "10:00") }), 3);

  await click(onOffTodayClick, client, ALICE, String(frontend._id), cairo(MONDAY, "10:05"));
  assert.match(client.updates().find((u) => u.channel === `D${ALICE}`).text, /Enjoy your day off/);
  assert.equal((await ReminderModel.findOne({ userId: ALICE }).lean()).status, "off");
  assert.ok(await TimeOffModel.exists({ userId: ALICE, day: MONDAY }));

  await saveTodayStandup({ team: frontend, userId: BOB, answers: answers(), now: cairo(MONDAY, "10:30") });
  assert.equal(await runReminderTick({ client, logger, now: cairo(MONDAY, "11:00") }), 1);
  assert.deepEqual(client.dms().slice(3).map((d) => d.channel), [CAROL]); // not ALICE (off), not BOB (wrote)

  await runReportTick({ client, logger, now: cairo(MONDAY, "12:00") });
  const card = client.posts().find((p) => p.channel === "C0FRONT" && p.text.startsWith("📋"));
  assert.equal(card.text, "📋 Frontend standup: 1 of 2 posted");
  assert.match(textOf(card.blocks), /⏳ Still missing:\* U0CAROL\n\*🏖️ Off today:\* U0ALICE/);

  await publishHome(client, ALICE, cairo(MONDAY, "12:05"));
  const home = client.published().at(-1).view;
  assert.match(textOf(home.blocks), /\*Frontend\* · 🏖️ Off today/);
  assert.ok(buttonsOf(home).includes(NOT_OFF_ACTION));
});

test("Not off after all: the follow-up reminder comes back", async () => {
  const client = fakeClient();
  await runReminderTick({ client, logger, now: cairo(MONDAY, "10:00") });
  await click(onOffTodayClick, client, ALICE, String(frontend._id), cairo(MONDAY, "10:05"));
  await click(onNotOffClick, client, ALICE, "", cairo(MONDAY, "10:30")); // from Home: no team in the button

  assert.equal(await TimeOffModel.countDocuments(), 0);
  assert.equal(await runReminderTick({ client, logger, now: cairo(MONDAY, "11:00") }), 3);
  assert.ok(client.dms().slice(3).some((d) => d.channel === ALICE && /Still waiting/.test(d.text)));
});

test("writing a standup cancels the day off", async () => {
  const client = fakeClient();
  await markOff(ALICE, TODAY());
  const view = buildStandupModal(frontend);
  const values = Object.fromEntries(answers().map((a) => [a.questionKey, { answer: { value: a.text || "No" } }]));
  await onStandupSubmit({ ack, body: { user: { id: ALICE } }, view: { ...view, state: { values } }, client, logger });

  assert.equal(await TimeOffModel.countDocuments({ userId: ALICE }), 0);
  assert.equal(await StandupModel.countDocuments({ userId: ALICE }), 1);
});

test("/ourpulse remind skips people who are off, and says who they are", async () => {
  const client = fakeClient();
  await markOff(ALICE, TODAY());
  const replies = [];
  await remindNow({ command: { user_id: BOB }, args: ["frontend"], client, respond: async (t) => replies.push(t), logger });
  assert.deepEqual(client.dms().map((d) => d.channel).sort(), [BOB, CAROL]);
  assert.match(replies[0], /🏖️ Off today: <@U0ALICE>/);
});

// --- History ---

test("history: 'Loading…' at once, then the last 7 days of your team, newest first", async () => {
  const today = TODAY();
  await writeOn(ALICE, today);
  await writeOn(BOB, addDays(today, -1), "waiting for the API");
  await writeOn(ALICE, addDays(today, -10)); // older than 7 days: not shown at first
  const client = fakeClient();

  await openHistory({ command: { user_id: ALICE, trigger_id: "trig" }, args: [], client, respond: async () => {} });
  assert.equal(client.opened()[0].blocks[0].text.text, "⏳ Loading…");
  const { view_id, view } = client.viewUpdates()[0];
  assert.equal(view_id, "V1");
  const text = textOf(view.blocks);
  assert.match(text, /showing \*1–2\* of \*2\*/);
  assert.ok(text.indexOf("*U0ALICE*") < text.indexOf("*U0BOB*")); // newest first
  assert.match(text, /⚠️ Is anything blocking you\?\*\nwaiting for the API/);
});

test("history: dates, pages and a person; access is checked again on every click", async () => {
  const today = TODAY();
  for (let i = 0; i < 12; i++) await writeOn(ALICE, addDays(today, -i));
  await writeOn(BOB, today);
  const client = fakeClient();
  await openHistory({ command: { user_id: CAROL, trigger_id: "trig" }, args: [], client, respond: async () => {} });

  // Each click sends the filters the modal holds (private_metadata) + what changed
  const act = async (userId, action) => {
    const current = client.viewUpdates().at(-1).view;
    await onHistoryAction({ ack, body: { user: { id: userId }, view: { id: "V1", private_metadata: current.private_metadata } }, action, client });
    return client.viewUpdates().at(-1).view;
  };

  let view = await act(CAROL, { action_id: HISTORY_ACTIONS.from, selected_date: addDays(today, -20) });
  assert.match(textOf(view.blocks), /showing \*1–10\* of \*13\*/);
  assert.deepEqual(view.blocks.at(-1).elements.map((b) => b.action_id), [HISTORY_ACTIONS.older]);

  view = await act(CAROL, { action_id: HISTORY_ACTIONS.older, value: "1" });
  assert.match(textOf(view.blocks), /showing \*11–13\* of \*13\*/);
  assert.deepEqual(view.blocks.at(-1).elements.map((b) => b.action_id), [HISTORY_ACTIONS.newer]);

  view = await act(CAROL, { action_id: HISTORY_ACTIONS.person, selected_option: { value: BOB } });
  assert.match(textOf(view.blocks), /showing \*1–1\* of \*1\*/); // a new person starts again at page 1

  // CAROL leaves the team while the modal is open: the next click gets a notice, not the history
  await TeamModel.updateOne({ key: "frontend" }, { $pull: { members: CAROL } });
  view = await act(CAROL, { action_id: HISTORY_ACTIONS.to, selected_date: today });
  assert.match(textOf(view.blocks), /can't see this team's history/);
});

test("history: someone in no team can't open it; an admin sees every team", async () => {
  const client = fakeClient();
  const replies = [];
  await openHistory({ command: { user_id: OUTSIDER, trigger_id: "t" }, args: [], client, respond: async (t) => replies.push(t) });
  assert.match(replies[0], /not in a team yet/);
  assert.equal(client.opened().length, 0);

  await openHistory({ command: { user_id: ADMIN, trigger_id: "t" }, args: ["testing"], client, respond: async () => {} });
  const [teamSelect] = client.viewUpdates()[0].view.blocks[0].elements;
  assert.deepEqual(teamSelect.options.map((o) => o.text.text), ["Backend", "Frontend", "Testing"]);
  assert.equal(teamSelect.initial_option.text.text, "Testing");
});

// --- Blockers ---

test("/ourpulse blockers: the open ones in your teams, oldest first; 'No' closes them", async () => {
  const today = TODAY();
  await writeOn(ALICE, addDays(today, -2), "waiting for the keys");
  await writeOn(ALICE, addDays(today, -1), "still waiting");
  await writeOn(BOB, addDays(today, -1), "need the design");
  await writeOn(BOB, today, "No");
  const client = fakeClient();
  const replies = [];
  const respond = async (t) => replies.push(t);

  await showBlockers({ command: { user_id: CAROL }, args: [], client, respond });
  assert.match(replies[0], /^\*🚧 Frontend\*\n• \*U0ALICE\*: still waiting _\(since .+ · 2 standups\)_$/);

  await showBlockers({ command: { user_id: OUTSIDER }, args: ["frontend"], client, respond });
  assert.match(replies[1], /not in a team yet/);
  await showBlockers({ command: { user_id: ADMIN }, args: ["testing"], client, respond });
  assert.equal(replies[2], "✅ No open blockers in *Testing* in the last 7 days");
});

// --- The weekly summary ---

test("weekly summary: posted once on Thursday at 15:00, with each person's week, days off and blockers", async () => {
  for (const day of ["2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", THURSDAY]) await writeOn(ALICE, day);
  await writeOn(BOB, "2026-11-15");
  await writeOn(BOB, "2026-11-16", "need the design");
  await TimeOffModel.create({ userId: BOB, day: "2026-11-17" });
  const client = fakeClient();

  assert.equal(await runWeeklyTick({ client, logger, now: cairo("2026-11-18", "15:00") }), 0); // Wednesday
  const both = await Promise.all([1, 2].map(() => runWeeklyTick({ client, logger, now: cairo(THURSDAY, "15:00") })));
  assert.equal(both[0] + both[1], 1); // two ticks at once (two copies of the bot): one summary
  assert.equal(await runWeeklyTick({ client, logger, now: cairo(THURSDAY, "15:01") }), 0);

  const [summary] = client.posts().filter((p) => p.text.startsWith("📊"));
  // ALICE 5/5; BOB wrote 2, off 1, missed 2 → 2/4; CAROL 0/5. Today counts: it's after the 12:00 report
  assert.equal(summary.text, "📊 Frontend weekly summary: 7 of 14 standups posted");
  const text = textOf(summary.blocks);
  assert.match(text, /• \*U0ALICE\*: 5\/5 ✅\n• \*U0BOB\*: 2\/4 · 🏖️ 1 day off\n• \*U0CAROL\*: 0\/5/);
  assert.match(text, /1 standup with a blocker this week · 1 still open\n• \*U0BOB\*: need the design/);
  assert.equal((await WeeklyReportModel.findOne().lean()).status, "posted");
});

test("/ourpulse weekly: posts it now, then refreshes the same message; deleting the team removes it", async () => {
  const client = fakeClient();
  const replies = [];
  const run = () => weeklyNow({ args: ["frontend"], client, respond: async (t) => replies.push(t), logger });

  await run();
  assert.match(replies[0], /📊 The weekly summary was posted in <#C0FRONT>/);
  await run();
  assert.match(replies[1], /🔄 Today's weekly summary was refreshed/);
  assert.equal(client.updates().length, 1);

  await deleteTeamWithData(frontend._id);
  assert.equal(await WeeklyReportModel.countDocuments(), 0);
});

// --- Numbers on Home ---

test("home: your streak and last 7 days, and the team's numbers on its lead's card", async () => {
  for (const day of ["2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", THURSDAY]) await writeOn(ALICE, day);
  await writeOn(CAROL, "2026-11-18", "waiting for QA");
  const client = fakeClient();
  const now = cairo(THURSDAY, "12:30");

  await publishHome(client, ALICE, now);
  assert.match(textOf(client.published().at(-1).view.blocks), /✅ Posted today\n🔥 5-day streak · last 7 days: 5 of 5/);

  // BOB is the lead. ALICE 5/5, BOB 0/4, CAROL 1/4 (today isn't expected yet on Home) → 6/13 = 46%
  await publishHome(client, BOB, now);
  assert.match(textOf(client.published().at(-1).view.blocks), /📈 Last 7 days: 46% posted · 🚧 1 open blocker\n/);
});
