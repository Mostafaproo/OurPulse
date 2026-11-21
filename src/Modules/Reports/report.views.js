// What the report message looks like (Block Kit). Plain functions: data in → object out, no Slack, no database
import { plain, mrkdwn, escapeMrkdwn, limitText } from "../../Utils/slackText.js";
import { dayLabel } from "../../Utils/day.js";
import { blockersOf, highlightKeysOf, isNothing } from "../../Utils/blockers.js";
import { standupBlocks } from "../Standup/standup.views.js";

const MAX_BLOCKS = 50; //          max blocks in one Slack message
const SECTION_TEXT_MAX = 3000; //  max length of a section's text
const BLOCKER_PREVIEW = 200; //    "blocking you?" is shortened in the card; the full text is in the details

const nameOf = (profiles, userId) => profiles.get(userId)?.name ?? userId;

/** The report = a card (numbers, who's blocked, who's missing) + details: "thread" (replies the controller sends), "byPerson"
 * (falls back to byQuestion past 50 blocks), "byQuestion", or "none" (async). profiles = Map: userId → { name, avatarUrl }.
 * off = Set of the members who took the day off (step 6) */
export function buildReport({ team, day, standups, profiles, details, off = new Set() }) {
  const card = buildCard({ team, day, standups, profiles, details, off });

  let body = [];
  if (details === "byPerson") {
    body = byPersonBlocks({ team, standups, profiles });
    if (card.length + body.length > MAX_BLOCKS) body = byQuestionBlocks({ team, standups, profiles });
  } else if (details === "byQuestion") {
    body = byQuestionBlocks({ team, standups, profiles });
  }

  const { wrote, total } = counts(team, standups, off);
  return {
    text: `📋 ${team.name} standup: ${wrote} of ${total} posted`, // for the notification
    blocks: [...card, ...body],
  };
}

/** How many team members wrote. Someone off who didn't write isn't counted at all (not posted, not missing) */
function counts(team, standups, off = new Set()) {
  const wroteIds = new Set(standups.map((s) => s.userId));
  const offIds = team.members.filter((id) => !wroteIds.has(id) && off.has(id));
  return {
    wrote: team.members.filter((id) => wroteIds.has(id)).length,
    total: team.members.length - offIds.length,
    missing: team.members.filter((id) => !wroteIds.has(id) && !off.has(id)),
    offIds,
  };
}

const names = (profiles, ids) => ids.map((id) => escapeMrkdwn(nameOf(profiles, id))).join(", ");

/** The card: the first thing the lead sees */
function buildCard({ team, day, standups, profiles, details, off }) {
  const { wrote, total, missing, offIds } = counts(team, standups, off);
  const highlightKeys = highlightKeysOf(team);

  // The real blockers from everyone, in one place ("No" and "None" aren't blockers: step 6)
  const blockers = standups.flatMap((standup) =>
    blockersOf(standup, highlightKeys).map((answer) => {
      const preview = limitText(escapeMrkdwn(answer.text.replace(/\s+/g, " ")), BLOCKER_PREVIEW);
      return `• *${escapeMrkdwn(nameOf(profiles, standup.userId))}*: ${preview}`;
    }),
  );

  const offText = offIds.length > 0 ? ` · 🏖️ ${offIds.length} off` : "";
  const blocks = [
    { type: "header", text: plain(`📋 ${team.name} standup`) },
    { type: "context", elements: [mrkdwn(`${dayLabel(day)} · *${wrote}* of *${total}* posted${offText}`)] },
  ];

  if (blockers.length > 0) {
    blocks.push({ type: "section", text: mrkdwn(limitText(`*⚠️ Needs help*\n${blockers.join("\n")}`, SECTION_TEXT_MAX)) });
  }

  const lines = [
    missing.length > 0 ? `*⏳ Still missing:* ${names(profiles, missing)}` : "✅ *Everyone on the team posted today*",
    ...(offIds.length > 0 ? [`*🏖️ Off today:* ${names(profiles, offIds)}`] : []),
  ];
  blocks.push({ type: "section", text: mrkdwn(limitText(lines.join("\n"), SECTION_TEXT_MAX)) });

  if (details === "thread" && standups.length > 0) {
    blocks.push({ type: "context", elements: [mrkdwn("Standups are in the thread 👇")] });
  }
  return blocks;
}

/** Each person: a divider + their avatar and name + their answers */
function byPersonBlocks({ team, standups, profiles }) {
  return standups.flatMap((standup) => [
    { type: "divider" },
    ...standupBlocks({ team, standup, author: profiles.get(standup.userId) ?? { name: standup.userId }, withTeam: false }),
  ]);
}

/** Each question: its title + each person's answer on its own line */
function byQuestionBlocks({ team, standups, profiles }) {
  const blocks = [];
  for (const question of team.questions) {
    const lines = standups.flatMap((standup) => {
      const answer = standup.answers.find((a) => a.questionKey === question.key && a.text);
      // Under an important question, "No" and "None" are noise: only real blockers are listed
      if (!answer || (question.highlight && isNothing(answer.text))) return [];
      return [`• *${escapeMrkdwn(nameOf(profiles, standup.userId))}*: ${escapeMrkdwn(answer.text)}`];
    });
    if (lines.length === 0) continue; // a question nobody answered (like "blocking you?" when there's nothing): hidden

    const icon = question.highlight ? "⚠️ " : "";
    const text = `*${icon}${escapeMrkdwn(question.label)}*\n${lines.join("\n")}`;
    blocks.push({ type: "divider" }, { type: "section", text: mrkdwn(limitText(text, SECTION_TEXT_MAX)) });
  }
  return blocks;
}
