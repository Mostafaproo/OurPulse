// What the weekly summary looks like (step 6). Plain function: data in → object out, no Slack, no database
import { plain, mrkdwn, escapeMrkdwn, limitText } from "../../Utils/slackText.js";
import { shortDayLabel } from "../../Utils/day.js";
import { blockerLines } from "../Blockers/blocker.views.js";
import { describeWeekly, weeklyOf } from "./weekly.schedule.js";

const SECTION_TEXT_MAX = 3000;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** One person: "• *Mona*: 4/5 · 🏖️ 1 day off". A full week gets ✅, a week all off says so */
function personLine({ wrote, expected, off }, name) {
  const offText = off > 0 ? ` · 🏖️ ${plural(off, "day")} off` : "";
  if (expected === 0) return `• *${name}*: ${off > 0 ? "🏖️ off all week" : "no workdays"}`;
  return `• *${name}*: ${wrote}/${expected}${wrote === expected ? " ✅" : ""}${offText}`;
}

/** summary = teamWeek(...) from stats.service.js, profiles = Map: userId → { name } */
export function buildWeeklyReport({ team, summary, profiles }) {
  const nameOf = (userId) => escapeMrkdwn(profiles.get(userId)?.name ?? userId);
  const range = `${shortDayLabel(summary.from)} – ${shortDayLabel(summary.to)}`;
  const rate = summary.rate === null ? "" : ` (${summary.rate}%)`;

  const blocks = [
    { type: "header", text: plain(`📊 ${team.name} · weekly summary`) },
    { type: "context", elements: [mrkdwn(`${range} · ${plural(summary.days.length, "workday")}`)] },
  ];

  if (summary.days.length === 0) {
    blocks.push({ type: "section", text: mrkdwn("No workdays in these 7 days, so nothing to sum up 🌴") });
  } else {
    blocks.push({ type: "section", text: mrkdwn(`*📈 ${summary.wrote} of ${summary.expected} standups posted${rate}*`) });
    const people = summary.people.map((person) => personLine(person, nameOf(person.userId)));
    if (people.length > 0) {
      blocks.push({ type: "section", text: mrkdwn(limitText(`*👤 Each person*\n${people.join("\n")}`, SECTION_TEXT_MAX)) });
    }
  }

  const raised = `*🚧 Blockers:* ${plural(summary.raised, "standup")} with a blocker this week · ${summary.open.length} still open`;
  const blockers = summary.open.length > 0
    ? `${raised}\n${blockerLines({ open: summary.open, profiles, today: summary.to }).join("\n")}`
    : summary.raised > 0 ? `${raised} 🎉` : "*🚧 Blockers:* none this week 🎉";
  blocks.push({ type: "section", text: mrkdwn(limitText(blockers, SECTION_TEXT_MAX)) });

  blocks.push({ type: "context", elements: [mrkdwn(`${describeWeekly(weeklyOf(team))} · change it in the team settings`)] });

  return {
    text: `📊 ${team.name} weekly summary: ${summary.wrote} of ${summary.expected} standups posted`, // for the notification
    blocks,
  };
}
