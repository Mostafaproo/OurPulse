// اختبارات الـ Utils: التاريخ بتوقيت التيم، ونصوص Slack
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayIn, dayLabel, isValidTimeZone, localTime } from "../src/Utils/day.js";
import { escapeMrkdwn, limitText, cmd } from "../src/Utils/slackText.js";

test("dayIn uses the team timezone, not UTC", () => {
  // 10:30 بالليل UTC يوم 15 = 12:30 بعد نص الليل في القاهرة يوم 16 (الشتا: UTC+2)
  const lateNight = new Date("2026-11-15T22:30:00Z");
  assert.equal(lateNight.toISOString().slice(0, 10), "2026-11-15");
  assert.equal(dayIn("Africa/Cairo", lateNight), "2026-11-16");
});

test("dayIn follows Egypt summer time (UTC+3)", () => {
  assert.equal(dayIn("Africa/Cairo", new Date("2026-07-01T20:30:00Z")), "2026-07-01"); // 11:30 بالليل
  assert.equal(dayIn("Africa/Cairo", new Date("2026-07-01T21:30:00Z")), "2026-07-02"); // 12:30 بعد نص الليل
});

test("dayLabel is a readable English date", () => {
  assert.equal(dayLabel("2026-11-16"), "Monday, November 16");
});

test("localTime: weekday and minutes in Cairo, midnight is 00 not 24", () => {
  assert.deepEqual(localTime("Africa/Cairo", new Date("2026-11-16T10:30:00+02:00")), { weekday: 1, minutes: 630 });
  assert.deepEqual(localTime("Africa/Cairo", new Date("2026-11-15T22:05:00Z")), { weekday: 1, minutes: 5 });
});

test("isValidTimeZone", () => {
  assert.equal(isValidTimeZone("Africa/Cairo"), true);
  assert.equal(isValidTimeZone("Cairo"), false);
});

test("escapeMrkdwn stops user text from becoming mentions or links", () => {
  assert.equal(escapeMrkdwn("<!channel> & <@U123>"), "&lt;!channel&gt; &amp; &lt;@U123&gt;");
});

test("limitText cuts long text without leaving a broken entity", () => {
  assert.equal(limitText("short", 10), "short");
  assert.equal(limitText("abcdefghij", 5), "abcd…");
  assert.equal(limitText("ab &amp; cd", 6), "ab …");
});

test("cmd is a plain code span with no hidden characters, so it can be copied and pasted", () => {
  assert.equal(cmd("/ourpulse"), "`/ourpulse`");
});
