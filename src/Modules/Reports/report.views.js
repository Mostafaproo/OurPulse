// شكل رسالة الملخص (Block Kit). functions عادية: data داخلة ← object طالع، من غير Slack ولا database
import { plain, mrkdwn, escapeMrkdwn, limitText } from "../../Utils/slackText.js";
import { dayLabel } from "../../Utils/day.js";
import { standupBlocks } from "../Standup/standup.views.js";

const MAX_BLOCKS = 50; //          أقصى عدد blocks في رسالة واحدة في Slack
const SECTION_TEXT_MAX = 3000; //  أقصى طول لنص section
const BLOCKER_PREVIEW = 200; //    "معطلاك؟" في الكارت بتتختصر، والكلام كله في التفاصيل

const nameOf = (profiles, userId) => profiles.get(userId)?.name ?? userId;

/**
 * رسالة الملخص = كارت (الأرقام، ومين معطّل، ومين لسه مكتبش) + التفاصيل حسب details:
 * - "thread": التفاصيل مش هنا، هي ردود تحت الرسالة (الـ controller بيبعتها)
 * - "byPerson": كل واحد وإجاباته. لو طلعوا أكتر من 50 block، بنختصر لـ byQuestion
 * - "byQuestion": كل سؤال وإجابات الكل عليه
 * - "none": الكارت بس (async: كل طابور اتنشر لوحده)
 *
 * profiles = Map: userId ← { name, avatarUrl }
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
    text: `📋 ${team.name} standup: ${wrote} of ${total} posted`, // للإشعار
    blocks: [...card, ...body],
  };
}

/** كام واحد من أعضاء التيم كتب */
function counts(team, standups) {
  const wroteIds = new Set(standups.map((s) => s.userId));
  return {
    wrote: team.members.filter((id) => wroteIds.has(id)).length,
    total: team.members.length,
    missing: team.members.filter((id) => !wroteIds.has(id)),
  };
}

/** الكارت: أول حاجة الـ lead بيشوفها */
function buildCard({ team, day, standups, profiles, details }) {
  const { wrote, total, missing } = counts(team, standups);
  const highlightKeys = new Set(team.questions.filter((q) => q.highlight).map((q) => q.key));

  // كل إجابات "معطلاك؟" (والأسئلة المهمة) من الكل، في مكان واحد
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

/** كل واحد: خط فاصل + صورته واسمه + إجاباته */
function byPersonBlocks({ team, standups, profiles }) {
  return standups.flatMap((standup) => [
    { type: "divider" },
    ...standupBlocks({ team, standup, author: profiles.get(standup.userId) ?? { name: standup.userId }, withTeam: false }),
  ]);
}

/** كل سؤال: عنوانه + إجابة كل واحد في سطر */
function byQuestionBlocks({ team, standups, profiles }) {
  const blocks = [];
  for (const question of team.questions) {
    const lines = standups.flatMap((standup) => {
      const answer = standup.answers.find((a) => a.questionKey === question.key && a.text);
      return answer ? [`• *${escapeMrkdwn(nameOf(profiles, standup.userId))}*: ${escapeMrkdwn(answer.text)}`] : [];
    });
    if (lines.length === 0) continue; // سؤال محدش جاوب عليه (زي "معطلاك؟" لما مفيش): ميظهرش

    const icon = question.highlight ? "⚠️ " : "";
    const text = `*${icon}${escapeMrkdwn(question.label)}*\n${lines.join("\n")}`;
    blocks.push({ type: "divider" }, { type: "section", text: mrkdwn(limitText(text, SECTION_TEXT_MAX)) });
  }
  return blocks;
}
