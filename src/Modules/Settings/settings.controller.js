// Settings from Slack (step 5): the Home tab, its buttons, and the forms
import {
  listTeams,
  findTeamById,
  findTeamByKey,
  updateTeam,
  createTeam,
  deleteTeamWithData,
} from "../Teams/team.service.js";
import { announceChannel } from "../Teams/team.controller.js";
import { findTodayStandup } from "../Standup/standup.service.js";
import { buildPickTeamModal } from "../Standup/standup.views.js";
import {
  buildHome,
  buildNoticeModal,
  buildTeamSettingsModal,
  readTeamSettings,
  buildQuestionsModal,
  readQuestions,
  buildMembersModal,
  readMembers,
  buildCreateTeamModal,
  readCreateTeam,
  withBanner,
} from "./settings.views.js";
import { DEFAULT_QUESTIONS } from "../../config/defaults.js";
import { getProfile, notifyUser } from "../../Utils/slackUsers.js";
import { isWorkspaceAdmin, canManageTeam, isTeamLead } from "../../Utils/permissions.js";
import { escapeMrkdwn } from "../../Utils/slackText.js";

const CHANNEL_HELP = "Add the bot to that channel first (type /invite @OurPulse in it), then save again";
const SOMETHING_WRONG = "Something went wrong 😕 Nothing was saved. Please try again.";

// --- 1) The Home tab ---

/** Builds the Home tab for this person and publishes it (views.publish). Each person sees a page made for them */
export const publishHome = async (client, userId) => {
  const teams = await listTeams();
  const { isAdmin } = await getProfile(client, userId);

  const myTeams = teams.filter((team) => team.members.includes(userId));
  const todays = await Promise.all(myTeams.map((team) => findTodayStandup(team, userId)));
  const wroteTeamIds = new Set(myTeams.filter((_, i) => todays[i]).map((team) => String(team._id)));

  const view = buildHome({
    myTeams,
    wroteTeamIds,
    manageable: isAdmin ? teams : teams.filter((team) => isTeamLead(team, userId)),
    isAdmin,
    canJoin: teams.some((team) => !team.members.includes(userId)),
  });
  await publishHomeView(client, userId, view);
};

// The pictures on top of the Home tab (HOME_BANNER_URL in .env), set once at start by bootstrap
let homeBanners = [];
let bannerRejected = false; // Slack refused the pictures: the page goes out without them until the bot restarts
// What Slack answers for a picture it can't use (e.g. "downloading image failed" comes back as invalid_arguments)
const PICTURE_ERRORS = ["invalid_blocks", "invalid_arguments"];

export const setHomeBanner = (urls = []) => {
  homeBanners = urls;
  bannerRejected = false;
};

/** views.publish with the pictures on top. If Slack rejects only the pictures (bad link, no access), the page goes out without them */
async function publishHomeView(client, userId, view) {
  if (homeBanners.length > 0 && !bannerRejected) {
    try {
      return await client.views.publish({ user_id: userId, view: withBanner(view, homeBanners) });
    } catch (err) {
      if (!PICTURE_ERRORS.includes(err.data?.error)) throw err;
      await client.views.publish({ user_id: userId, view }); // if this fails too, the picture wasn't the problem
      bannerRejected = true;
      const why = err.data.response_metadata?.messages?.join("; ") || err.message;
      console.warn(`⚠️ Slack rejected HOME_BANNER_URL, so the Home tab is shown without it: ${why}`);
      return;
    }
  }
  await client.views.publish({ user_id: userId, view });
}

/** Slack sends app_home_opened when someone opens the bot's page (the Home tab or the Messages tab) */
export const onHomeOpened = async ({ event, client, logger }) => {
  if (event.tab !== "home") return; // Messages tab: nothing to show
  try {
    await publishHome(client, event.user);
  } catch (err) {
    logger.error("Could not publish the Home tab:", err);
  }
};

/** After any change: refresh the page. If that fails, the change itself is saved, so we only log it */
const refreshHome = (client, userId, logger) =>
  publishHome(client, userId).catch((err) => logger.warn(`Could not refresh the Home tab: ${err.message}`));

/** /ourpulse settings: a link to the Home tab */
export const showSettingsLink = async ({ command, respond }) => {
  // A Slack deep link: opens the bot's page straight on the Home tab
  const url = `slack://app?team=${command.team_id}&id=${command.api_app_id}&tab=home`;
  await respond(
    `⚙️ Teams and settings live on the OurPulse *Home* tab: <${url}|open it here>, or click *OurPulse* under *Apps* in the sidebar.`,
  );
};

// --- 2) The buttons on the Home tab ---

/** Does the team exist, and can this person edit it? → { team } or { error } */
async function loadTeamForManager(client, userId, teamId) {
  const team = await findTeamById(teamId);
  if (!team) return { error: "This team no longer exists 🤷" };
  if (!(await canManageTeam(client, userId, team))) {
    return { error: `🔒 Only workspace admins and *${escapeMrkdwn(team.name)}* team leads can change this team` };
  }
  return { team };
}

/** A team button (Settings, Questions, Members): checks the permission **again on the server**, then opens the form */
const openForTeam = (buildView) => async ({ ack, body, action, client }) => {
  await ack();
  const userId = body.user.id;
  const { team, error } = await loadTeamForManager(client, userId, action.value);
  const view = error ? buildNoticeModal(error) : await buildView(team, { client, userId });
  await client.views.open({ trigger_id: body.trigger_id, view });
};

export const openTeamSettings = openForTeam((team) => buildTeamSettingsModal(team));
export const openTeamQuestions = openForTeam((team) => buildQuestionsModal(team));
export const openTeamMembers = openForTeam(async (team, { client, userId }) =>
  buildMembersModal(team, { canEditLeads: await isWorkspaceAdmin(client, userId) }),
);

/** "Join a team": the same "pick a team" form as /ourpulse join */
export const onJoinClick = async ({ ack, body, client }) => {
  await ack();
  const teams = await listTeams();
  const otherTeams = teams.filter((team) => !team.members.includes(body.user.id));
  const view = otherTeams.length > 0
    ? buildPickTeamModal(otherTeams, "Choose the team you want to join, then write its standup:")
    : buildNoticeModal("You're already in every team 😄");
  await client.views.open({ trigger_id: body.trigger_id, view });
};

/** "New team": admins only */
export const openCreateTeam = async ({ ack, body, client }) => {
  await ack();
  const view = (await isWorkspaceAdmin(client, body.user.id))
    ? buildCreateTeamModal()
    : buildNoticeModal("🔒 Only workspace admins can create teams");
  await client.views.open({ trigger_id: body.trigger_id, view });
};

/** "Delete" (after Slack asked "are you sure?"): admins only */
export const onDeleteTeam = async ({ ack, body, action, client, logger }) => {
  await ack();
  const userId = body.user.id;
  if (!(await isWorkspaceAdmin(client, userId))) {
    return client.views.open({ trigger_id: body.trigger_id, view: buildNoticeModal("🔒 Only workspace admins can delete teams") });
  }

  const team = await findTeamById(action.value);
  if (team) {
    const deleted = await deleteTeamWithData(team._id);
    await notifyUser(
      client,
      userId,
      `🗑️ Deleted the *${escapeMrkdwn(team.name)}* team with ${deleted.standups} standup(s), ${deleted.reminders} reminder(s) and ${deleted.reports} report(s).`,
    );
  }
  await refreshHome(client, userId, logger);
};

// --- 3) Form submissions ---
// Each: check permission → validate (errors in the form) → ack → save → refresh Home. Lost permission → a message instead

export const onTeamSettingsSubmit = async ({ ack, body, view, client, logger }) => {
  const userId = body.user.id;
  const { team, error } = await loadTeamForManager(client, userId, JSON.parse(view.private_metadata).teamId);
  if (error) return ack({ response_action: "update", view: buildNoticeModal(error) });

  const { fields, channelId, errors } = readTeamSettings(view);
  if (Object.keys(errors).length > 0) return ack({ response_action: "errors", errors });

  // A new channel? Try writing in it before saving (like /ourpulse link)
  if (channelId && channelId !== team.channelId) {
    const problem = await announceChannel(client, channelId, fields.name);
    if (problem) return ack({ response_action: "errors", errors: { channel: `${CHANNEL_HELP} (${problem})` } });
  }

  await ack();
  await saveAndRefresh({ client, userId, logger, save: () => updateTeam(team._id, { ...fields, channelId }) });
};

export const onQuestionsSubmit = async ({ ack, body, view, client, logger }) => {
  const userId = body.user.id;
  const { team, error } = await loadTeamForManager(client, userId, JSON.parse(view.private_metadata).teamId);
  if (error) return ack({ response_action: "update", view: buildNoticeModal(error) });

  const { questions, errors } = readQuestions(view, team);
  if (Object.keys(errors).length > 0) return ack({ response_action: "errors", errors });

  await ack();
  await saveAndRefresh({ client, userId, logger, save: () => updateTeam(team._id, { questions }) });
};

export const onMembersSubmit = async ({ ack, body, view, client, logger }) => {
  const userId = body.user.id;
  const { team, error } = await loadTeamForManager(client, userId, JSON.parse(view.private_metadata).teamId);
  if (error) return ack({ response_action: "update", view: buildNoticeModal(error) });

  const { members, leads } = readMembers(view);
  const fields = { members };
  // Leads can only be changed by an admin, even if a non-admin sends this field
  if (leads !== undefined && (await isWorkspaceAdmin(client, userId))) fields.leads = leads;

  await ack();
  await saveAndRefresh({ client, userId, logger, save: () => updateTeam(team._id, fields) });
};

export const onCreateTeamSubmit = async ({ ack, body, view, client, logger }) => {
  const userId = body.user.id;
  if (!(await isWorkspaceAdmin(client, userId))) {
    return ack({ response_action: "update", view: buildNoticeModal("🔒 Only workspace admins can create teams") });
  }

  const { name, key, channelId, errors } = readCreateTeam(view);
  if (Object.keys(errors).length > 0) return ack({ response_action: "errors", errors });

  const taken = await findTeamByKey(key);
  if (taken) {
    return ack({ response_action: "errors", errors: { key: `"${key}" is already used by the ${taken.name} team. Choose another short name.` } });
  }
  if (channelId) {
    const problem = await announceChannel(client, channelId, name);
    if (problem) return ack({ response_action: "errors", errors: { channel: `${CHANNEL_HELP} (${problem})` } });
  }

  await ack();
  await saveAndRefresh({
    client,
    userId,
    logger,
    save: () => createTeam({ key, name, channelId, questions: DEFAULT_QUESTIONS.map((q) => ({ ...q })) }),
  });
};

/** Saves; if that fails, tells the person (the form is already closed); finally refreshes the Home tab */
async function saveAndRefresh({ client, userId, logger, save }) {
  try {
    await save();
  } catch (err) {
    logger.error(err);
    await notifyUser(client, userId, SOMETHING_WRONG);
  }
  await refreshHome(client, userId, logger);
}
