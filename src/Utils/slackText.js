export const SECTION_TEXT_MAX = 3000; // Slack's limit for a section's text

export const cmd = (text) => `\`${text}\``; // inline code, e.g. `/ourpulse help`
export const plain = (text) => ({ type: "plain_text", text, emoji: true });
export const mrkdwn = (text) => ({ type: "mrkdwn", text });

// Escape anything a user typed, or an answer with <!channel> would ping the whole channel
export function escapeMrkdwn(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Cuts long text without leaving half an &amp; at the end
export function limitText(text, max) {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).replace(/&[a-z]*$/, "") + "…";
}

// The Slack error code (like not_in_channel), or undefined for any other error
export const slackErrorCode = (err) => err?.data?.error;
