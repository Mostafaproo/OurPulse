// "🏖️ Off today" (step 6), from a reminder message or the Home tab. Off = no more reminders today in any team, and the
// daily reports show "off" instead of "still missing". Writing a standup, or "Not off after all", undoes it
import { listTeams, findTeamById } from "../Teams/team.service.js";
import { markOff, clearOff } from "./timeoff.service.js";
import { closeReminders } from "../Reminders/reminder.controller.js";
import { refreshPostedReport } from "../Reports/report.controller.js";
import { publishHome } from "../Settings/settings.controller.js";
import { dayIn } from "../../Utils/day.js";

/** Today for this person: in the timezone of the team whose button they clicked, or of their first team (from Home) */
async function todayFor(userId, teamId, now) {
  const myTeams = (await listTeams()).filter((team) => team.members.includes(userId));
  const clicked = (teamId && (await findTeamById(teamId))) || myTeams[0];
  return { myTeams, day: dayIn(clicked?.timezone ?? "Africa/Cairo", now) };
}

/** After going off or coming back: the reminder messages, every posted report they're in, and their Home tab */
async function refreshEverywhere({ client, logger, userId, day, myTeams, off, now }) {
  const warn = (what) => (err) => logger.warn(`Could not refresh ${what}: ${err.message}`);
  for (const team of myTeams) {
    if (off) await closeReminders({ client, logger, team, userId, day, off: true }).catch(warn("the reminders"));
    await refreshPostedReport({ client, team, day }).catch(warn(`the ${team.key} report`));
  }
  await publishHome(client, userId, now).catch(warn("the Home tab"));
}

// `now` is only passed by the tests (a fake clock, like runReminderTick); Slack never sends it
export const onOffTodayClick = async ({ ack, body, action, client, logger, now = new Date() }) => {
  await ack();
  const userId = body.user.id;
  const { myTeams, day } = await todayFor(userId, action.value, now);
  await markOff(userId, day);
  await refreshEverywhere({ client, logger, userId, day, myTeams, off: true, now });
};

export const onNotOffClick = async ({ ack, body, action, client, logger, now = new Date() }) => {
  await ack();
  const userId = body.user.id;
  const { myTeams, day } = await todayFor(userId, action.value, now);
  await clearOff(userId, day);
  // The next tick sends any reminder still due today (the follow-up, for example)
  await refreshEverywhere({ client, logger, userId, day, myTeams, off: false, now });
};
