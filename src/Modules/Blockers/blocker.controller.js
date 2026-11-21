// /ourpulse blockers [team] (step 6): the blockers still open in your teams over the last 7 days, oldest first.
// A blocker closes by itself when the person's next standup says nothing is blocking them
import { listTeams } from "../Teams/team.service.js";
import { standupsBetween } from "../Standup/standup.service.js";
import { blockerLines } from "./blocker.views.js";
import { openBlockers } from "../../Utils/blockers.js";
import { viewableTeams } from "../../Utils/permissions.js";
import { getProfiles } from "../../Utils/slackUsers.js";
import { addDays, dayIn } from "../../Utils/day.js";
import { cmd, escapeMrkdwn, limitText } from "../../Utils/slackText.js";

export const WINDOW_DAYS = 7;

export const showBlockers = async ({ command, args, client, respond }) => {
  const teams = await viewableTeams(client, command.user_id, await listTeams());
  if (teams.length === 0) return respond(`You're not in a team yet. Join one with ${cmd("/ourpulse join")}`);

  let chosen = teams;
  if (args[0]) {
    const team = teams.find((t) => t.key === args[0].toLowerCase());
    if (!team) {
      return respond(`I can't show ${cmd(args[0])}: there's no such team, or you're not in it. Try: ${teams.map((t) => cmd(t.key)).join(", ")}`);
    }
    chosen = [team];
  }

  const sections = [];
  for (const team of chosen) {
    const today = dayIn(team.timezone);
    const open = openBlockers(team, await standupsBetween(team, addDays(today, -(WINDOW_DAYS - 1)), today));
    if (open.length === 0) continue;
    const profiles = await getProfiles(client, open.map((b) => b.userId));
    sections.push(`*🚧 ${escapeMrkdwn(team.name)}*\n${blockerLines({ open, profiles, today }).join("\n")}`);
  }

  if (sections.length === 0) {
    const where = chosen.length === 1 ? ` in *${escapeMrkdwn(chosen[0].name)}*` : "";
    return respond(`✅ No open blockers${where} in the last ${WINDOW_DAYS} days`);
  }
  // A Slack message's text can be up to 40,000 characters; we stay far below that
  await respond(limitText(sections.join("\n\n"), 12000));
};
