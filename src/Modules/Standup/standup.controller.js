// Standup: opening the form, receiving the answers, and saving. Posting to the channel moved to Reports (step 4)
import { listTeams, findTeamById, addMember } from "../Teams/team.service.js";
import { findTodayStandup, saveTodayStandup } from "./standup.service.js";
import {
  TEAM_BLOCK,
  buildPickTeamModal,
  readPickedTeamId,
  buildStandupModal,
  readStandupAnswers,
} from "./standup.views.js";
import { publishStandup, refreshPostedReport } from "../Reports/report.controller.js";
import { closeReminders } from "../Reminders/reminder.controller.js";
import { publishHome } from "../Settings/settings.controller.js";
import { clearOff } from "../TimeOff/timeoff.service.js";
import { notifyUser } from "../../Utils/slackUsers.js";
import { cmd } from "../../Utils/slackText.js";

const NO_TEAMS = `No teams yet 🤷 An admin needs to run ${cmd("npm run seed")} first`;

// --- 1) Commands: they open the form ---

/** /ourpulse: if the person is in one team, open the form right away; otherwise ask which team first */
export const openStandup = async ({ command, client, respond }) => {
  const teams = await listTeams();
  if (teams.length === 0) return respond(NO_TEAMS);

  const userId = command.user_id;
  const myTeams = teams.filter((team) => team.members.includes(userId));

  let view;
  if (myTeams.length === 1) {
    const existing = await findTodayStandup(myTeams[0], userId);
    view = buildStandupModal(myTeams[0], existing);
  } else if (myTeams.length === 0) {
    view = buildPickTeamModal(teams, "Hi 👋 You're not in a team yet. Choose your team:");
  } else {
    view = buildPickTeamModal(myTeams, "You're in more than one team. Which team is this standup for?");
  }

  // trigger_id is valid for only 3 seconds after the command was typed, so we must get here fast
  await client.views.open({ trigger_id: command.trigger_id, view });
};

/** /ourpulse join: join another team (for people who work with more than one team) */
export const openJoin = async ({ command, client, respond }) => {
  const teams = await listTeams();
  if (teams.length === 0) return respond(NO_TEAMS);

  const otherTeams = teams.filter((team) => !team.members.includes(command.user_id));
  if (otherTeams.length === 0) return respond("You're already in every team 😄");

  await client.views.open({
    trigger_id: command.trigger_id,
    view: buildPickTeamModal(otherTeams, "Choose the team you want to join, then write its standup:"),
  });
};

// --- 2) Form submissions ---

/** A team was picked: add the person to it, and replace the same modal with the standup form (response_action: "update") */
export const onPickTeamSubmit = async ({ ack, body, view }) => {
  const userId = body.user.id;
  const team = await addMember(readPickedTeamId(view), userId);
  if (!team) {
    return ack({ response_action: "errors", errors: { [TEAM_BLOCK]: "This team no longer exists, please choose another one" } });
  }

  const existing = await findTodayStandup(team, userId);
  await ack({ response_action: "update", view: buildStandupModal(team, existing) });
};

/** The standup was written and "Send" was clicked */
export const onStandupSubmit = async ({ ack, body, view, client, logger }) => {
  const userId = body.user.id;
  const { teamId } = JSON.parse(view.private_metadata);
  const team = await findTeamById(teamId);
  if (!team) {
    await ack();
    return notifyUser(client, userId, "This team was deleted 😕 Your standup was not saved");
  }

  // Validation must happen before ack: that's the only time we can show errors inside the form
  const { answers, errors } = readStandupAnswers(view, team);
  if (Object.keys(errors).length > 0) {
    return ack({ response_action: "errors", errors });
  }

  await ack(); // closes the modal. The user isn't waiting on anything after this

  let standup;
  let outcome;
  let wasOff = false;
  try {
    standup = await saveTodayStandup({ team, userId, answers });
    // Writing means they're working today: a "🏖️ Off today" for this day is cancelled (step 6)
    wasOff = await clearOff(userId, standup.day);
    outcome = await publishStandup({ client, team, standup }); // in the channel, or waiting for the report
  } catch (err) {
    logger.error(err);
    return notifyUser(client, userId, `Something went wrong and your standup may not have been saved 😕 Please try again with ${cmd("/ourpulse")}`);
  }

  // Reminder messages with a button turn into ✅ (and if it's waiting for the report, they say when it will be posted).
  // In its own catch: if this fails, the standup itself is saved, so we won't tell them "something went wrong"
  const closed = await closeReminders({ client, logger, team, userId, day: standup.day, note: outcome.note }).catch(
    (err) => {
      logger.warn(`Could not close reminders: ${err.message}`);
      return 0;
    },
  );

  // The standup is waiting for the report, and no reminder message turned ✅ to say so? Send them a private message.
  // Only the first time in the day (createdAt = updatedAt), not on every edit
  const firstTimeToday = standup.createdAt.getTime() === standup.updatedAt.getTime();
  if (outcome.confirm && closed === 0 && firstTimeToday) {
    await notifyUser(client, userId, outcome.confirm);
  }

  // They were off: their other teams' posted reports showed them as "off", now they're back to "still missing" there
  if (wasOff) {
    const others = (await listTeams()).filter((t) => t.members.includes(userId) && String(t._id) !== String(team._id));
    for (const other of others) {
      await refreshPostedReport({ client, team: other, day: standup.day }).catch((err) =>
        logger.warn(`Could not refresh the ${other.key} report: ${err.message}`),
      );
    }
  }

  // Their Home tab is refreshed: "⏳ Not posted yet" → "✅ Posted today" (step 5)
  await publishHome(client, userId).catch((err) => logger.warn(`Could not refresh the Home tab: ${err.message}`));
};
