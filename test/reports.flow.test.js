// The report end to end on a real MongoDB (a temporary database, dropped at the end), a fake Slack and a fake clock.
// Needs MongoDB running on 127.0.0.1:27017
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import TeamModel from "../src/Database/Models/team.model.js";
import StandupModel from "../src/Database/Models/standup.model.js";
import ReportModel from "../src/Database/Models/report.model.js";
import ReminderModel from "../src/Database/Models/reminder.model.js";
import { DEFAULT_TEAMS } from "../src/config/defaults.js";
import { seedTeams, findTeamByKey } from "../src/Modules/Teams/team.service.js";
import { saveTodayStandup } from "../src/Modules/Standup/standup.service.js";
import { buildStandupModal } from "../src/Modules/Standup/standup.views.js";
import { onStandupSubmit } from "../src/Modules/Standup/standup.controller.js";
import { claimReport, markReportFailed } from "../src/Modules/Reports/report.service.js";
import { publishStandup, runReportTick, reportNow } from "../src/Modules/Reports/report.controller.js";
import { dayIn } from "../src/Utils/day.js";

const TEST_DB = "mongodb://127.0.0.1:27017/ourpulse_test_reports";
const cairo = (date, time) => new Date(`${date}T${time}:00+02:00`);
const MONDAY = "2026-11-16";
const [ALICE, BOB, CAROL] = ["U0ALICE", "U0BOB", "U0CAROL"];
const quietLogger = { info() {}, warn() {}, error() {} };

before(async () => {
  await mongoose.connect(TEST_DB, { serverSelectionTimeoutMS: 3000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([TeamModel.init(), StandupModel.init(), ReportModel.init(), ReminderModel.init()]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  await Promise.all([TeamModel.deleteMany({}), StandupModel.deleteMany({}), ReportModel.deleteMany({}), ReminderModel.deleteMany({})]);
  await seedTeams(DEFAULT_TEAMS);
  await TeamModel.updateOne({ key: "frontend" }, { $set: { members: [ALICE, BOB, CAROL], channelId: "C0FRONT" } });
});

const frontend = () => findTeamByKey("frontend");
const setReport = (fields) =>
  TeamModel.updateOne({ key: "frontend" }, { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`report.${k}`, v])) });

/** A fake Slack: records every call. postError = an error for any message to a channel */
function fakeClient({ postError } = {}) {
  const calls = [];
  let ts = 1;
  const record = (method, fn) => async (args) => {
    calls.push({ method, args });
    return fn(args);
  };
  return {
    calls,
    posts: () => calls.filter((c) => c.method === "chat.postMessage" && c.args.channel === "C0FRONT").map((c) => c.args),
    updates: () => calls.filter((c) => c.method === "chat.update").map((c) => c.args),
    dms: () => calls.filter((c) => c.method === "chat.postMessage" && c.args.channel.startsWith("U")).map((c) => c.args),
    chat: {
      postMessage: record("chat.postMessage", (args) => {
        if (postError && args.channel.startsWith("C")) {
          throw Object.assign(new Error(postError), { data: { ok: false, error: postError } });
        }
        return { ok: true, channel: args.channel, ts: `1763300000.0000${String(ts++).padStart(2, "0")}` };
      }),
      update: record("chat.update", () => ({ ok: true })),
    },
    users: {
      info: record("users.info", ({ user }) => ({ ok: true, user: { id: user, real_name: user, profile: { display_name: user.slice(2) } } })),
    },
  };
}

const answers = (text, blockers = "") => [
  { questionKey: "yesterday", question: "What did you do yesterday?", text },
  { questionKey: "today", question: "What will you do today?", text: `${text} 2` },
  { questionKey: "blockers", question: "Is anything blocking you?", text: blockers },
];

/** Writes the standup (with a fake clock) and posts it the way onStandupSubmit does */
async function write(client, userId, text, time, blockers = "") {
  const team = await frontend();
  const standup = await saveTodayStandup({ team, userId, answers: answers(text, blockers), now: cairo(MONDAY, time) });
  return publishStandup({ client, team, standup });
}

const tick = (client, time, date = MONDAY) => runReportTick({ client, logger: quietLogger, now: cairo(date, time) });
const blocksText = (message) => message.blocks.flatMap((b) => [b.text?.text, ...(b.elements ?? []).map((e) => e.text)]).join("\n");

test("summary + thread: nothing in the channel before 12:00, then one report with the standups in its thread", async () => {
  const client = fakeClient();
  const outcome = await write(client, ALICE, "login", "09:30", "waiting for the API");
  await write(client, BOB, "UI", "10:15");
  assert.match(outcome.note, /12:00/);
  assert.match(outcome.confirm, /<#C0FRONT>/);
  assert.equal(client.posts().length, 0);

  assert.equal(await tick(client, "11:59"), 0);
  assert.equal(await tick(client, "12:00"), 1);

  const [card, ...replies] = client.posts();
  assert.equal(card.text, "📋 Frontend standup: 2 of 3 posted");
  assert.match(blocksText(card), /Needs help/);
  assert.match(blocksText(card), /Still missing:\* CAROL/);
  assert.equal(replies.length, 2);
  assert.ok(replies.every((r) => r.thread_ts === "1763300000.000001"));

  const report = await ReportModel.findOne().lean();
  assert.equal(report.status, "posted");
  assert.equal(report.details, "thread");
  const alice = await StandupModel.findOne({ userId: ALICE }).lean();
  assert.deepEqual(alice.message, { channel: "C0FRONT", ts: "1763300000.000002" }); // their reply in the thread

  assert.equal(await tick(client, "12:01"), 0); // only once
  assert.equal(client.posts().length, 3);
});

test("late or edited standup after the report: a reply in the thread, and the card numbers update", async () => {
  const client = fakeClient();
  await write(client, ALICE, "login", "09:30");
  await tick(client, "12:00");
  const cardTs = "1763300000.000001"; // the first message sent = the card (the fake client hands out ts values in order)

  await write(client, CAROL, "tests", "12:30"); // late
  const late = client.posts().at(-1);
  assert.equal(late.thread_ts, cardTs);
  const cardUpdate = client.updates().find((u) => u.ts === cardTs);
  assert.equal(cardUpdate.text, "📋 Frontend standup: 2 of 3 posted");

  await write(client, ALICE, "login + review", "12:40"); // an edit
  const aliceReply = client.updates().find((u) => u.ts === "1763300000.000002");
  assert.match(blocksText(aliceReply), /login \+ review/);
  assert.match(blocksText(aliceReply), /edited/);
  assert.equal(client.posts().length, 3); // the card + Alice's reply + Carol's reply: no new messages for the edit
});

test("byQuestion: everything in one message, and a late standup updates that same message", async () => {
  await setReport({ style: "byQuestion" });
  const client = fakeClient();
  await write(client, ALICE, "login", "09:30");
  await write(client, BOB, "UI", "10:00");
  await tick(client, "12:00");

  assert.equal(client.posts().length, 1); // no thread
  const report = client.posts()[0];
  assert.match(blocksText(report), /\*What did you do yesterday\?\*\n• \*ALICE\*: login\n• \*BOB\*: UI/);

  await write(client, CAROL, "tests", "12:30");
  assert.equal(client.posts().length, 1);
  const updated = client.updates().at(-1);
  assert.equal(updated.ts, "1763300000.000001");
  assert.match(blocksText(updated), /• \*CAROL\*: tests/);
  assert.match(blocksText(updated), /Everyone on the team posted/);
});

test("async: each standup is posted right away, and at 12:00 only the card", async () => {
  await setReport({ mode: "async" });
  const client = fakeClient();
  const outcome = await write(client, ALICE, "login", "09:30");
  assert.deepEqual(outcome, {});
  assert.equal(client.posts().length, 1);
  assert.equal(client.posts()[0].thread_ts, undefined);

  await tick(client, "12:00");
  assert.equal(client.posts().length, 2);
  assert.equal((await ReportModel.findOne().lean()).details, "none");
  assert.doesNotMatch(blocksText(client.posts()[1]), /thread/);

  await write(client, BOB, "UI", "12:30"); // late: its own message + the card is updated
  assert.equal(client.posts().length, 3);
  assert.ok(client.updates().some((u) => u.text === "📋 Frontend standup: 2 of 3 posted"));
});

test("no report on Friday, without a channel, without members, or when turned off", async () => {
  const client = fakeClient();
  assert.equal(await tick(client, "12:00", "2026-11-20"), 0);

  await TeamModel.updateOne({ key: "frontend" }, { $set: { channelId: null } });
  assert.equal(await tick(client, "12:00"), 0);
  await TeamModel.updateOne({ key: "frontend" }, { $set: { channelId: "C0FRONT", members: [] } });
  assert.equal(await tick(client, "12:00"), 0);
  await TeamModel.updateOne({ key: "frontend" }, { $set: { members: [ALICE] } });
  await setReport({ enabled: false });
  assert.equal(await tick(client, "12:00"), 0);
  assert.equal(client.calls.length, 0);
});

test("a report that fails is recorded and not retried every minute", async () => {
  const client = fakeClient({ postError: "not_in_channel" });
  assert.equal(await tick(client, "12:00"), 0);
  const report = await ReportModel.findOne().lean();
  assert.equal(report.status, "failed");
  assert.equal(report.error, "not_in_channel");

  const attempts = client.calls.length;
  await tick(client, "12:01");
  assert.equal(client.calls.length, attempts);
});

test("/ourpulse report: retries a failed report, then refreshes it when called again", async () => {
  const team = await frontend();
  const today = dayIn(team.timezone); // the command works on the real today
  const failed = await claimReport({ team, day: today });
  await markReportFailed(failed._id, "not_in_channel");

  const replies = [];
  const respond = async (text) => replies.push(text);
  const client = fakeClient();

  await reportNow({ args: ["frontend"], client, respond, logger: quietLogger });
  assert.match(replies.at(-1), /📋 The report was posted/);
  assert.equal(client.posts().length, 1);
  assert.equal((await ReportModel.findOne().lean()).status, "posted");

  await reportNow({ args: ["Frontend"], client, respond, logger: quietLogger });
  assert.match(replies.at(-1), /🔄/);
  assert.equal(client.posts().length, 1); // updated, not sent again
  assert.equal(client.updates().length, 1);
});

test("/ourpulse report: tells you to link the team first", async () => {
  await TeamModel.updateOne({ key: "frontend" }, { $set: { channelId: null } });
  const replies = [];
  await reportNow({ args: ["frontend"], client: fakeClient(), respond: async (t) => replies.push(t), logger: quietLogger });
  assert.match(replies[0], /\/ourpulse link frontend/);
});

test("summary: writing before the report sends one DM saying when it will be posted (not on every edit)", async () => {
  const team = await frontend();
  const client = fakeClient();
  const form = buildStandupModal(team, null);
  const submit = () =>
    onStandupSubmit({
      ack: async () => {},
      body: { user: { id: ALICE } },
      view: { ...form, state: { values: { yesterday: { answer: { value: "a" } }, today: { answer: { value: "b" } }, blockers: { answer: { value: "" } } } } },
      client,
      logger: quietLogger,
    });

  await submit();
  await submit(); // an edit
  const dms = client.dms();
  assert.equal(dms.length, 1);
  assert.match(dms[0].text, /with the 12:00 report/);
  assert.equal(client.posts().length, 0);
});
