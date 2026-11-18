// What the report message looks like (Block Kit). Plain functions: data in → object out, no Slack, no database
import { plain, mrkdwn, escapeMrkdwn, limitText } from "../../Utils/slackText.js";
import { dayLabel } from "../../Utils/day.js";
import { standupBlocks } from "../Standup/standup.views.js";

const MAX_BLOCKS = 50; //          max blocks in one Slack message
const SECTION_TEXT_MAX = 3000; //  max length of a section's text
const BLOCKER_PREVIEW = 200; //    "blocking you?" is shortened in the card; the full text is in the details

const nameOf = (profiles, userId) => profiles.get(userId)?.name ?? userId;

/**
 * The report message = a card (the numbers, who's blocked, who hasn't written yet) + the details, based on details:
 * - "thread": the details aren't here; they're replies under the message (the controller sends them)
 * - "byPerson": each person and their answers. If that's more than 50 blocks, we fall back to byQuestion
 * - "byQuestion": each question and everyone's answers to it
 * - "none": the card only (async: each standup was posted on its own)
 *
 * profiles = Map: userId → { name, avatarUrl }
 */
export function buildReport({ team, day, standups, profiles, details }) {
  const card = buildCard({ team, day, standups, profiles, details });

  let body = [];
  if (details === "byPerson") {
    body = byPersonBlocks({ team, standups, profiles });
    if (card.length + body.length > MAX_BLOCKS) body = byQuestionBlocks({ team, standups, profiles });
  } else if (details === "byQuestion") {
    body = byQuestionBlocks({ team, standups, profiles });
  }

  const { wrote, total } = counts(team, standups);
  return {
    text: `📋 ${team.name} standup: ${wrote} of ${total} posted`, // for the notification
    blocks: [...card, ...body],
  };
}

/** How many team members wrote */
function counts(team, standups) {
  const wroteIds = new Set(standups.map((s) => s.userId));
  return {
    wrote: team.members.filter((id) => wroteIds.has(id)).length,
    total: team.members.length,
    missing: team.members.filter((id) => !wroteIds.has(id)),
  };
}

/** The card: the first thing the lead sees */
function buildCard({ team, day, standups, profiles, details }) {
  const { wrote, total, missing } = counts(team, standups);
  const highlightKeys = new Set(team.questions.filter((q) => q.highlight).map((q) => q.key));

  // All the "blocking you?" answers (and other highlight questions) from everyone, in one place
  const blockers = standups.flatMap((standup) =>
    standup.answers
      .filter((answer) => answer.text && highlightKeys.has(answer.questionKey))
      .map((answer) => {
        const preview = limitText(escapeMrkdwn(answer.text.replace(/\s+/g, " ")), BLOCKER_PREVIEW);
        return `• *${escapeMrkdwn(nameOf(profiles, standup.userId))}*: ${preview}`;
      }),
  );

  const blocks = [
    { type: "header", text: plain(`📋 ${team.name} standup`) },
    { type: "context", elements: [mrkdwn(`${dayLabel(day)} · *${wrote}* of *${total}* posted`)] },
  ];

  if (blockers.length > 0) {
    blocks.push({ type: "section", text: mrkdwn(limitText(`*⚠️ Needs help*\n${blockers.join("\n")}`, SECTION_TEXT_MAX)) });
  }

  const missingText = missing.length > 0
    ? `*⏳ Still missing:* ${missing.map((id) => escapeMrkdwn(nameOf(profiles, id))).join(", ")}`
    : "✅ *Everyone on the team posted today*";
  blocks.push({ type: "section", text: mrkdwn(limitText(missingText, SECTION_TEXT_MAX)) });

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
      return answer ? [`• *${escapeMrkdwn(nameOf(profiles, standup.userId))}*: ${escapeMrkdwn(answer.text)}`] : [];
    });
    if (lines.length === 0) continue; // a question nobody answered (like "blocking you?" when there's nothing): hidden

    const icon = question.highlight ? "⚠️ " : "";
    const text = `*${icon}${escapeMrkdwn(question.label)}*\n${lines.join("\n")}`;
    blocks.push({ type: "divider" }, { type: "section", text: mrkdwn(limitText(text, SECTION_TEXT_MAX)) });
  }
  return blocks;
}
