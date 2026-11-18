// Small helpers for writing Slack text

/** A command inside a code span: `/ourpulse help` */
export const cmd = (text) => `\`${text}\``;

/** A plain_text object: Slack requires it in titles, buttons and labels */
export const plain = (text) => ({ type: "plain_text", text, emoji: true });

/** A mrkdwn object: for formatted text (bold, mentions and links) */
export const mrkdwn = (text) => ({ type: "mrkdwn", text });

/** Escape any user text before it goes into mrkdwn, or an answer with <!channel> would ping the whole channel */
export function escapeMrkdwn(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Cuts the text if it's over the limit, without leaving a cut-off &amp; at the end */
export function limitText(text, max) {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).replace(/&[a-z]*$/, "") + "…";
}

/** The error code Slack returned (like not_in_channel), or undefined if the error isn't from Slack */
export const slackErrorCode = (err) => err?.data?.error;
