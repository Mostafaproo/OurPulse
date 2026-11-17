// أدوات صغيرة لكتابة نصوص Slack

/** أمر جوه code span: `/ourpulse help` */
export const cmd = (text) => `\`${text}\``;

/** plain_text object: Slack بيطلبه في العناوين والزراير والـ labels */
export const plain = (text) => ({ type: "plain_text", text, emoji: true });

/** mrkdwn object: للنص اللي فيه تنسيق (bold و mentions و links) */
export const mrkdwn = (text) => ({ type: "mrkdwn", text });

/**
 * أي نص كتبه مستخدم لازم يتعمله escape قبل ما يتحط في mrkdwn.
 * من غيره، حد يكتب <!channel> في إجابته هيعمل mention لكل الناس في الـ channel
 */
export function escapeMrkdwn(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** يقص النص لو أطول من الحد، من غير ما يسيب &amp; مقطوعة في الآخر */
export function limitText(text, max) {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).replace(/&[a-z]*$/, "") + "…";
}

/** كود الـ error اللي Slack رجّعه (زي not_in_channel)، أو undefined لو الـ error مش من Slack */
export const slackErrorCode = (err) => err?.data?.error;
