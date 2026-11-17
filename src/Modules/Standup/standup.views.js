// شكل الطابور في Slack (Block Kit): الفورمز، وقراية اللي اتكتب فيها، ورسالة الـ channel.
// كلها functions عادية: بتاخد data وترجّع objects، من غير Slack ولا database، فسهل نختبرها
import { plain, mrkdwn, escapeMrkdwn, limitText } from "../../Utils/slackText.js";
import { dayIn, dayLabel } from "../../Utils/day.js";

// callback_id: بيه الـ route بيعرف أنهي فورم اتعمله submit (router.view)
export const VIEW_IDS = Object.freeze({
  pickTeam: "ourpulse_pick_team",
  standup: "ourpulse_standup",
});

export const TEAM_BLOCK = "team";
const SELECT_ACTION = "value";
const ANSWER_ACTION = "answer";

// أقصى طول لنص section block في Slack
const SECTION_TEXT_MAX = 3000;

// ---------------------------------------------------------------------------
// الفورمز
// ---------------------------------------------------------------------------

/** فورم "اختار التيم" */
export function buildPickTeamModal(teams, intro) {
  return {
    type: "modal",
    callback_id: VIEW_IDS.pickTeam,
    title: plain("Daily standup"),
    submit: plain("Next"),
    close: plain("Cancel"),
    blocks: [
      { type: "section", text: mrkdwn(intro) },
      {
        type: "input",
        block_id: TEAM_BLOCK,
        label: plain("Team"),
        element: {
          type: "static_select",
          action_id: SELECT_ACTION,
          placeholder: plain("Choose a team"),
          options: teams.map((team) => ({ text: plain(team.name), value: String(team._id) })),
        },
      },
    ],
  };
}

/** الـ ID بتاع التيم اللي اتختار في فورم "اختار التيم" */
export function readPickedTeamId(view) {
  return view.state.values[TEAM_BLOCK]?.[SELECT_ACTION]?.selected_option?.value;
}

/**
 * فورم الطابور: خانة لكل سؤال من أسئلة التيم.
 * لو الشخص كتب الطابور النهارده (existing)، الخانات بتتملي بإجاباته عشان يعدّلها
 */
export function buildStandupModal(team, existing, now = new Date()) {
  const previous = new Map((existing?.answers ?? []).map((a) => [a.questionKey, a.text]));
  const header = `*${escapeMrkdwn(team.name)}* team · ${dayLabel(dayIn(team.timezone, now))}`;

  return {
    type: "modal",
    callback_id: VIEW_IDS.standup,
    // private_metadata = مكان نشيل فيه أي حاجة نحتاجها وقت الـ submit (مش بتظهر للمستخدم)
    private_metadata: JSON.stringify({ teamId: String(team._id) }),
    title: plain(existing ? "Edit standup" : "Daily standup"),
    submit: plain(existing ? "Save changes" : "Send"),
    close: plain("Cancel"),
    blocks: [
      {
        type: "context",
        elements: [mrkdwn(existing ? `${header} · You already wrote it today, you can edit it` : header)],
      },
      ...team.questions.map((question) => ({
        type: "input",
        block_id: question.key, // كل سؤال الـ block_id بتاعه هو الـ key بتاعه
        optional: Boolean(question.optional), // undefined ← false صريحة
        label: plain(question.label),
        element: {
          type: "plain_text_input",
          action_id: ANSWER_ACTION,
          multiline: true,
          max_length: 3000,
          ...(question.placeholder && { placeholder: plain(question.placeholder) }),
          ...(previous.get(question.key) && { initial_value: previous.get(question.key) }),
        },
      })),
    ],
  };
}

/**
 * يقرا الإجابات من الفورم بعد الـ submit، ويرجّع:
 * - answers: جاهزة تتحفظ
 * - errors: { block_id: "رسالة" } لو فيه خانة مطلوبة فاضية (أو فيها مسافات بس)
 */
export function readStandupAnswers(view, team) {
  const values = view.state.values;
  const answers = [];
  const errors = {};

  for (const question of team.questions) {
    // لو السؤال اتضاف للتيم بعد ما الفورم اتفتح، مش هيبقى ليه خانة: نتجاهله
    if (!values[question.key]) continue;

    const text = (values[question.key][ANSWER_ACTION]?.value ?? "").trim();
    if (!text && !question.optional) {
      errors[question.key] = "Please write something here 🙏";
    }
    answers.push({ questionKey: question.key, question: question.label, text });
  }

  return { answers, errors };
}

// ---------------------------------------------------------------------------
// رسالة الطابور في الـ channel
// ---------------------------------------------------------------------------

/**
 * صورة واسم صاحب الطابور + إجاباته. بتتستخدم في رسالة الطابور، وفي الملخص (byPerson)
 * author = { name, avatarUrl } (من users.info)
 */
export function standupBlocks({ team, standup, author, withTeam = true }) {
  const highlightKeys = new Set(team.questions.filter((q) => q.highlight).map((q) => q.key));
  const title = withTeam
    ? `*${escapeMrkdwn(author.name)}* · *${escapeMrkdwn(team.name)}* standup`
    : `*${escapeMrkdwn(author.name)}*`;

  const header = {
    type: "context",
    elements: [
      ...(author.avatarUrl ? [{ type: "image", image_url: author.avatarUrl, alt_text: author.name }] : []),
      mrkdwn(title),
    ],
  };

  // الإجابات الفاضية (زي "معطلاك؟" لما مفيش) مش بتظهر
  const answerBlocks = standup.answers
    .filter((answer) => answer.text)
    .map((answer) => {
      const icon = highlightKeys.has(answer.questionKey) ? "⚠️ " : "";
      const text = `*${icon}${escapeMrkdwn(answer.question)}*\n${escapeMrkdwn(answer.text)}`;
      return { type: "section", text: mrkdwn(limitText(text, SECTION_TEXT_MAX)) };
    });

  return [header, ...answerBlocks];
}

/**
 * رسالة طابور شخص واحد (في الـ channel، أو رد في thread الملخص)
 * edited = true لو ده تعديل لرسالة اتنشرت قبل كده
 */
export function buildStandupMessage({ team, standup, author, edited = false }) {
  const footer = {
    type: "context",
    elements: [mrkdwn(`${dayLabel(standup.day)}${edited ? " · ✏️ edited" : ""}`)],
  };

  return {
    // text = اللي بيظهر في الإشعارات، وللناس اللي بتستخدم screen reader
    text: `${author.name} posted the ${team.name} standup`,
    blocks: [...standupBlocks({ team, standup, author }), footer],
  };
}
