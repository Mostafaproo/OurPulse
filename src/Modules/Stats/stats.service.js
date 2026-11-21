// Loads standups and days off, then hands them to the math in stats.js (for Home and the weekly summary)
import StandupModel from "../../Database/Models/standup.model.js";
import { offDaysOf } from "../TimeOff/timeoff.service.js";
import { scheduleOf } from "../Reminders/reminder.schedule.js";
import { addDays, dayIn } from "../../Utils/day.js";
import { blockersOf, highlightKeysOf, openBlockers } from "../../Utils/blockers.js";
import { participation, percent, streakOf, workdaysBetween } from "./stats.js";

const STREAK_LOOKBACK_DAYS = 120;
const NONE = new Set();

/** One person in one team (their Home tab): { wroteToday, offToday, streak, last7: { wrote, expected, off } } */
export async function personStats(team, userId, now = new Date()) {
  const today = dayIn(team.timezone, now);
  const from = addDays(today, -STREAK_LOOKBACK_DAYS);
  const [days, offByUser] = await Promise.all([
    StandupModel.distinct("day", { team: team._id, userId, day: { $gte: from, $lte: today } }),
    offDaysOf([userId], from, today),
  ]);
  const wrote = new Set(days);
  const off = offByUser.get(userId) ?? NONE;
  const { days: workdays } = scheduleOf(team);
  return {
    wroteToday: wrote.has(today),
    offToday: off.has(today),
    streak: streakOf({ today, workdays, wrote, off }),
    last7: participation({ days: workdaysBetween(addDays(today, -6), today, workdays), wrote, off, today }),
  };
}

/** A team over the 7 days ending on `day`: each member's numbers, the team rate, and the blockers (raised and still open).
 * countToday: the weekly summary counts today as a workday that should have a standup by now */
export async function teamWeek(team, day, { countToday = false } = {}) {
  const from = addDays(day, -6);
  const [standups, offByUser] = await Promise.all([
    StandupModel.find({ team: team._id, day: { $gte: from, $lte: day } }).sort({ day: 1, createdAt: 1 }).lean(),
    offDaysOf(team.members, from, day),
  ]);
  const days = workdaysBetween(from, day, scheduleOf(team).days);

  const people = team.members.map((userId) => {
    const wrote = new Set(standups.filter((s) => s.userId === userId).map((s) => s.day));
    return { userId, ...participation({ days, wrote, off: offByUser.get(userId) ?? NONE, today: day, countToday }) };
  });
  const wrote = people.reduce((sum, p) => sum + p.wrote, 0);
  const expected = people.reduce((sum, p) => sum + p.expected, 0);
  const highlightKeys = highlightKeysOf(team);

  return {
    from,
    to: day,
    days,
    people,
    wrote,
    expected,
    rate: percent(wrote, expected),
    raised: standups.filter((s) => blockersOf(s, highlightKeys).length > 0).length,
    open: openBlockers(team, standups),
  };
}
