// Reminders end to end on a real MongoDB (a temporary database, dropped at the end), a fake Slack and a fake clock.
// Needs MongoDB running on 127.0.0.1:27017
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import TeamModel from "../src/Database/Models/team.model.js";
import StandupModel from "../src/Database/Models/standup.model.js";
import ReminderModel from "../src/Database/Models/reminder.model.js";
import { DEFAULT_TEAMS } from "../src/config/defaults.js";
import { seedTeams, findTeamByKey, backfillTeamSettings } from "../src/Modules/Teams/team.service.js";
import { saveTodayStandup } from "../src/Modules/Standup/standup.service.js";
import { onStandupSubmit } from "../src/Modules/Standup/standup.controller.js";
import { VIEW_IDS, buildStandupModal } from "../src/Modules/Standup/standup.views.js";
import {
  runReminderTick,
  sendReminder,
  remindNow,
  onOpenStandupClick,
} from "../src/Modules/Reminders/reminder.controller.js";
import { dayIn } from "../src/Utils/day.js";

const TEST_DB = "mongodb://127.0.0.1:27017/ourpulse_test_reminders";
const cairo = (date, time) => new Date(`${date}T${time}:00+02:00`);
const MONDAY = "2026-11-16";
const [ALICE, BOB, CAROL] = ["U0ALICE", "U0BOB", "U0CAROL"];
const quietLogger = { info() {}, warn() {}, error() {} };

before(async () => {
  await mongoose.connect(TEST_DB, { serverSelectionTimeoutMS: 3000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([TeamModel.init(), StandupModel.init(), ReminderModel.init()]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

let frontend;
beforeEach(async () => {
  await Promise.all([TeamModel.deleteMany({}), StandupModel.deleteMany({}), ReminderModel.deleteMany({})]);
  await seedTeams(DEFAULT_TEAMS);
  await TeamModel.updateOne({ key: "frontend" }, { $set: { members: [ALICE, BOB, CAROL], channelId: "C0FRONT" } });
  frontend = await findTeamByKey("frontend");
});

/** A fake Slack: records every call. failFor = users whose DM fails */
function fakeClient({ failFor = [] } = {}) {
  const calls = [];
  let ts = 1;
  const record = (method, fn) => async (args) => {
    calls.push({ method, args });
    return fn(args);
  };
  return {
    calls,
    dms: () => calls.filter((c) => c.method === "chat.postMessage" && c.args.channel.startsWith("U")).map((c) => c.args),
    chat: {
      postMessage: record("chat.postMessage", (args) => {
        if (failFor.includes(args.channel)) {
          throw Object.assign(new Error("user_not_found"), { data: { ok: false, error: "user_not_found" } });
        }
        return { ok: true, channel: args.channel.startsWith("U") ? `D${args.channel}` : args.channel, ts: `1763300000.00000${ts++}` };
      }),
      update: record("chat.update", () => ({ ok: true })),
    },
    views: { open: record("views.open", () => ({ ok: true })) },
    users: {
      info: record("users.info", ({ user }) => ({
        ok: true,
        user: { id: user, real_name: user, is_admin: true, profile: { display_name: user } },
      })),
    },
  };
}

const tick = (client, time, date = MONDAY) => runReminderTick({ client, logger: quietLogger, now: cairo(date, time) });

test("10:00: a reminder DM with a button, only to members who have not written", async () => {
  await saveTodayStandup({ team: frontend, userId: BOB, answers: [], now: cairo(MONDAY, "09:30") });
  const client = fakeClient();

  assert.equal(await tick(client, "09:59"), 0);
  assert.equal(await tick(client, "10:00"), 2);

  const dms = client.dms();
  assert.deepEqual(dms.map((d) => d.channel).sort(), [ALICE, CAROL]);
  assert.equal(dms[0].blocks.at(-1).elements[0].value, String(frontend._id));

  const saved = await ReminderModel.find({ kind: "first" }).lean();
  assert.equal(saved.length, 2);
  assert.ok(saved.every((r) => r.status === "sent" && r.message.ts && r.day === MONDAY));
});

test("no duplicates: the next minutes, a restart, or two ticks at the same time", async () => {
  const client = fakeClient();
  await Promise.all([tick(client, "10:00"), tick(client, "10:00")]); // like two copies of the bot
  await tick(client, "10:01");
  await tick(client, "10:30");
  assert.equal(client.dms().length, 3); // ALICE, BOB and CAROL, once each
});

test("follow-up after an hour, only to whoever still has not written", async () => {
  const client = fakeClient();
  await tick(client, "10:00");
  await saveTodayStandup({ team: frontend, userId: ALICE, answers: [], now: cairo(MONDAY, "10:30") });

  assert.equal(await tick(client, "10:59"), 0);
  assert.equal(await tick(client, "11:00"), 2);
  const followUps = client.dms().slice(3);
  assert.deepEqual(followUps.map((d) => d.channel).sort(), [BOB, CAROL]);
  assert.match(followUps[0].text, /Still waiting/);

  assert.equal(await tick(client, "11:30"), 0); // the second one only once
});

test("nothing on Friday, after 13:00, or for a team with reminders off", async () => {
  const client = fakeClient();
  assert.equal(await tick(client, "10:00", "2026-11-20"), 0);
  assert.equal(await tick(client, "15:00"), 0);
  await TeamModel.updateOne({ key: "frontend" }, { $set: { "schedule.enabled": false } });
  assert.equal(await tick(client, "10:00"), 0);
  assert.equal(client.calls.length, 0);
});

test("a DM that fails is recorded and not retried every minute", async () => {
  const client = fakeClient({ failFor: [CAROL] });
  assert.equal(await tick(client, "10:00"), 2);
  const failed = await ReminderModel.findOne({ userId: CAROL }).lean();
  assert.equal(failed.status, "failed");
  assert.equal(failed.error, "user_not_found");

  const attempts = client.calls.length;
  await tick(client, "10:01");
  assert.equal(client.calls.length, attempts);
});

test("the button opens today's standup form", async () => {
  const client = fakeClient();
  await onOpenStandupClick({
    ack: async () => {},
    body: { user: { id: ALICE }, trigger_id: "trig-1" },
    action: { value: String(frontend._id) },
    client,
    respond: assert.fail,
  });
  const opened = client.calls.find((c) => c.method === "views.open").args;
  assert.equal(opened.trigger_id, "trig-1");
  assert.equal(opened.view.callback_id, VIEW_IDS.standup);
});

test("after writing the standup, the reminder loses its button and says ✅ (once)", async () => {
  const client = fakeClient();
  const today = dayIn(frontend.timezone); // onStandupSubmit uses the real clock
  await sendReminder({ client, logger: quietLogger, team: frontend, userId: ALICE, day: today, kind: "first" });

  const form = buildStandupModal(frontend, null);
  const submit = () =>
    onStandupSubmit({
      ack: async () => {},
      body: { user: { id: ALICE } },
      view: { ...form, state: { values: { yesterday: { answer: { value: "a" } }, today: { answer: { value: "b" } }, blockers: { answer: { value: "" } } } } },
      client,
      logger: quietLogger,
    });

  await submit();
  const closed = client.calls.find((c) => c.method === "chat.update" && c.args.channel === `D${ALICE}`)?.args;
  assert.ok(closed, "reminder DM should be updated");
  assert.match(closed.text, /✅/);
  assert.match(closed.text, /posted with the 12:00 report/); // Frontend is in summary mode (the default)
  assert.equal(closed.blocks.some((b) => b.type === "actions"), false);
  assert.equal((await ReminderModel.findOne({ userId: ALICE }).lean()).status, "answered");

  await submit(); // edited the standup: the reminder message isn't updated again
  const reminderUpdates = client.calls.filter((c) => c.method === "chat.update" && c.args.channel === `D${ALICE}`);
  assert.equal(reminderUpdates.length, 1);
});

test("/ourpulse remind: missing members only, once a day each", async () => {
  // Who can use it (admins and the lead) is tested in settings.flow.test.js (teamManagerOnly)
  const replies = [];
  const respond = async (text) => replies.push(text);
  const command = { user_id: ALICE };
  const today = dayIn(frontend.timezone);
  await saveTodayStandup({ team: frontend, userId: BOB, answers: [] });

  const client = fakeClient();
  await remindNow({ command, args: ["Frontend"], client, respond, logger: quietLogger });
  assert.deepEqual(client.dms().map((d) => d.channel).sort(), [ALICE, CAROL]);
  assert.match(replies.at(-1), /🔔/);
  assert.equal(await ReminderModel.countDocuments({ kind: "manual", day: today, sentBy: ALICE }), 2);

  await remindNow({ command, args: ["frontend"], client, respond, logger: quietLogger });
  assert.equal(client.dms().length, 2);
  assert.match(replies.at(-1), /⏭️/);
});

test("a manual reminder counts as the first one", async () => {
  const client = fakeClient();
  await sendReminder({ client, logger: quietLogger, team: frontend, userId: ALICE, day: MONDAY, kind: "manual", now: cairo(MONDAY, "09:30") });

  await tick(client, "10:00"); // ALICE was reminded manually at 9:30: no "first" on top of that
  const toAlice = client.dms().filter((d) => d.channel === ALICE);
  assert.equal(toAlice.length, 1);
});

test("settings: new teams get the defaults, old teams are backfilled by the seed", async () => {
  assert.deepEqual(
    { ...frontend.schedule },
    { enabled: true, days: [0, 1, 2, 3, 4], time: "10:00", followUpAfterMinutes: 60 },
  );
  assert.deepEqual({ ...frontend.report }, { enabled: true, mode: "summary", time: "12:00", style: "thread" });
  assert.deepEqual({ ...frontend.weekly }, { enabled: true, day: 4, time: "15:00" }); // step 6

  await TeamModel.collection.insertOne({ key: "legacy", name: "Legacy", questions: [{ key: "q", label: "Q" }], members: [] });
  assert.deepEqual(await backfillTeamSettings(), { schedule: 1, report: 1, leads: 1, weekly: 1 });
  const legacy = await findTeamByKey("legacy");
  assert.equal(legacy.schedule.time, "10:00");
  assert.equal(legacy.report.time, "12:00");
  assert.equal(legacy.weekly.day, 4);
  assert.deepEqual(await backfillTeamSettings(), { schedule: 0, report: 0, leads: 0, weekly: 0 });
});
