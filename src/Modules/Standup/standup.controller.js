import { listTeams, findTeamById, addMember } from "../Teams/team.service.js";
import { NO_TEAMS } from "../Teams/team.controller.js";
import { findTodayStandup, saveTodayStandup } from "./standup.service.js";
import {
  TEAM_BLOCK,
  buildPickTeamModal,
  readPickedTeamId,
  buildStandupModal,
  readStandupAnswers,
} from "./standup.views.js";
import { publishStandup } from "../Reports/report.controller.js";
import { closeReminders } from "../Reminders/reminder.controller.js";
import { publishHome } from "../Settings/settings.controller.js";
import { notifyUser } from "../../Utils/slackUsers.js";
import { cmd } from "../../Utils/slackText.js";

// /ourpulse: in one team → the form right away. In none or several → pick a team first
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

  await client.views.open({ trigger_id: command.trigger_id, view }); // trigger_id expires after 3 seconds
};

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

// A team was picked: join it, and swap the same modal for the standup form
export const onPickTeamSubmit = async ({ ack, body, view }) => {
  const userId = body.user.id;
  const team = await addMember(readPickedTeamId(view), userId);
  if (!team) {
    return ack({ response_action: "errors", errors: { [TEAM_BLOCK]: "This team no longer exists, please choose another one" } });
  }

  const existing = await findTodayStandup(team, userId);
  await ack({ response_action: "update", view: buildStandupModal(team, existing) });
};

export const onStandupSubmit = async ({ ack, body, view, client, logger }) => {
  const userId = body.user.id;
  const { teamId } = JSON.parse(view.private_metadata);
  const team = await findTeamById(teamId);
  if (!team) {
    await ack();
    return notifyUser(client, userId, "This team was deleted 😕 Your standup was not saved");
  }

  // Validate before ack(): it's the only chance to show errors inside the form
  const { answers, errors } = readStandupAnswers(view, team);
  if (Object.keys(errors).length > 0) return ack({ response_action: "errors", errors });

  await ack(); // closes the form

  let standup;
  let outcome;
  try {
    standup = await saveTodayStandup({ team, userId, answers });
    outcome = await publishStandup({ client, team, standup });
  } catch (err) {
    logger.error(err);
    return notifyUser(client, userId, `Something went wrong and your standup may not have been saved 😕 Please try again with ${cmd("/ourpulse")}`);
  }

  // The standup is saved now, so the steps below only log their errors
  const closed = await closeReminders({ client, logger, team, userId, day: standup.day, note: outcome.note }).catch(
    (err) => {
      logger.warn(`Could not close reminders: ${err.message}`);
      return 0;
    },
  );

  // Waiting for the report, and no reminder message told them so? Send a DM, on the first save of the day only
  const firstTimeToday = standup.createdAt.getTime() === standup.updatedAt.getTime();
  if (outcome.confirm && closed === 0 && firstTimeToday) {
    await notifyUser(client, userId, outcome.confirm);
  }

  await publishHome(client, userId).catch((err) => logger.warn(`Could not refresh the Home tab: ${err.message}`));
};
