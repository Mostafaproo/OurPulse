// Tests for the schedule math (reminder.schedule.js) and the reminder messages (reminder.views.js):
// no database, no Slack, and at any time we pick
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  scheduleState,
  nextReminderKind,
  scheduleOf,
  describeSchedule,
  toMinutes,
} from "../src/Modules/Reminders/reminder.schedule.js";
import {
  buildReminderMessage,
  buildReminderAnsweredMessage,
  OPEN_STANDUP_ACTION,
} from "../src/Modules/Reminders/reminder.views.js";
import { DEFAULT_SCHEDULE } from "../src/config/defaults.js";

// Cairo in November = UTC+2. Monday, November 16, 2026 is a workday, and Friday the 20th is off
const cairo = (date, time) => new Date(`${date}T${time}:00+02:00`);
const MONDAY = "2026-11-16";
const team = { _id: "665f00000000000000000001", name: "Frontend", timezone: "Africa/Cairo", schedule: { ...DEFAULT_SCHEDULE } };

const kindAt = (time, sent = {}, t = team, date = MONDAY) => {
  const now = cairo(date, time);
  return nextReminderKind({ state: scheduleState(t, now), firstSentAt: sent.first, followUpSentAt: sent.followUp, now });
};

test("toMinutes", () => {
  assert.equal(toMinutes("10:00"), 600);
  assert.equal(toMinutes("00:05"), 5);
});

test("first reminder: not before 10:00, yes from 10:00 for two hours", () => {
  assert.equal(kindAt("09:59"), null);
  assert.equal(kindAt("10:00"), "first");
  assert.equal(kindAt("11:59"), "first"); // was the bot down? still sends it
  assert.equal(kindAt("12:00"), null); //    more than two hours late: too late
});

test("no reminders on Friday and Saturday, or when reminders are off", () => {
  assert.equal(kindAt("10:00", {}, team, "2026-11-20"), null); // Friday
  assert.equal(kindAt("10:00", {}, team, "2026-11-21"), null); // Saturday
  assert.equal(kindAt("10:00", {}, team, "2026-11-15"), "first"); // Sunday
  const off = { ...team, schedule: { ...DEFAULT_SCHEDULE, enabled: false } };
  assert.equal(kindAt("10:00", {}, off), null);
});

test("follow-up: one hour after the first, once", () => {
  const first = cairo(MONDAY, "10:00");
  assert.equal(kindAt("10:59", { first }), null);
  assert.equal(kindAt("11:00", { first }), "followUp");
  assert.equal(kindAt("11:30", { first, followUp: cairo(MONDAY, "11:00") }), null);
});

test("follow-up counts from the real first reminder, not from 10:00", () => {
  // The bot was down until 11:30, so the first was sent at 11:30: the second doesn't come at 11:31
  const first = cairo(MONDAY, "11:30");
  assert.equal(kindAt("11:31", { first }), null);
  assert.equal(kindAt("12:30", { first }), "followUp");
  assert.equal(kindAt("13:00", { first }), null); // 10:00 + 60 + 120 = 13:00: too late
});

test("active window: from 10:00 until the last possible follow-up (13:00), workdays only", () => {
  const active = (time, t = team, date = MONDAY) => scheduleState(t, cairo(date, time)).active;
  assert.equal(active("09:59"), false);
  assert.equal(active("10:00"), true);
  assert.equal(active("12:59"), true);
  assert.equal(active("13:00"), false);
  assert.equal(active("10:30", team, "2026-11-20"), false); // Friday
  const noFollowUp = { ...team, schedule: { ...DEFAULT_SCHEDULE, followUpAfterMinutes: 0 } };
  assert.equal(active("11:59", noFollowUp), true);
  assert.equal(active("12:00", noFollowUp), false);
});

test("followUpAfterMinutes 0 means no second reminder", () => {
  const noFollowUp = { ...team, schedule: { ...DEFAULT_SCHEDULE, followUpAfterMinutes: 0 } };
  assert.equal(kindAt("11:30", { first: cairo(MONDAY, "10:00") }, noFollowUp), null);
});

test("a team saved before step 3 (no schedule) gets the defaults", () => {
  const old = { name: "Old", timezone: "Africa/Cairo" };
  assert.deepEqual(scheduleOf(old), { ...DEFAULT_SCHEDULE });
  assert.equal(kindAt("10:00", {}, old), "first");
});

test("describeSchedule", () => {
  assert.equal(describeSchedule(DEFAULT_SCHEDULE), "Sunday to Thursday at 10:00 · follow-up after 60 min");
  assert.equal(describeSchedule({ ...DEFAULT_SCHEDULE, days: [0, 2, 4], followUpAfterMinutes: 0 }), "Sunday, Tuesday, Thursday at 10:00");
  assert.equal(describeSchedule({ ...DEFAULT_SCHEDULE, days: [0, 1, 2, 3, 4, 5, 6] }), "Every day at 10:00 · follow-up after 60 min");
  assert.equal(describeSchedule({ ...DEFAULT_SCHEDULE, enabled: false }), "Reminders off");
});

test("reminder message: text for notifications, a button that carries the team id", () => {
  const message = buildReminderMessage({ team, day: MONDAY, kind: "first" });
  assert.equal(message.text, "Good morning 👋 Time for today's Frontend standup");
  const button = message.blocks.find((b) => b.type === "actions").elements[0];
  assert.equal(button.action_id, OPEN_STANDUP_ACTION);
  assert.equal(button.value, team._id);

  assert.match(buildReminderMessage({ team, day: MONDAY, kind: "followUp" }).text, /Still waiting/);
  assert.match(buildReminderMessage({ team, day: MONDAY, kind: "manual" }).text, /A reminder about/);
});

test("answered message has no button", () => {
  const message = buildReminderAnsweredMessage({ team, day: MONDAY });
  assert.match(message.text, /✅/);
  assert.equal(message.blocks.some((b) => b.type === "actions"), false);
});
