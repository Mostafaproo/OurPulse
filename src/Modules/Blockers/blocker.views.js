// How open blockers are written (step 6): used by /ourpulse blockers and the weekly summary
import { escapeMrkdwn, limitText } from "../../Utils/slackText.js";
import { shortDayLabel } from "../../Utils/day.js";

const PREVIEW = 200;

/** "• *Mona*: waiting for the API keys _(since Nov 16 · 3 standups)_", one line per blocker, oldest first */
export function blockerLines({ open, profiles, today }) {
  return open.map((blocker) => {
    const name = escapeMrkdwn(profiles.get(blocker.userId)?.name ?? blocker.userId);
    const text = limitText(escapeMrkdwn(blocker.text.replace(/\s+/g, " ")), PREVIEW);
    const since = blocker.since === today ? "today" : `since ${shortDayLabel(blocker.since)}`;
    const count = blocker.standups > 1 ? ` · ${blocker.standups} standups` : "";
    return `• *${name}*: ${text} _(${since}${count})_`;
  });
}
