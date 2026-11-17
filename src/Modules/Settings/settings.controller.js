// الإعدادات من Slack (الخطوة 5): صفحة Home، والزراير اللي فيها، والفورمز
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
} from "./settings.views.js";
import { DEFAULT_QUESTIONS } from "../../config/defaults.js";
import { getProfile, notifyUser } from "../../Utils/slackUsers.js";
import { isWorkspaceAdmin, canManageTeam, isTeamLead } from "../../Utils/permissions.js";
import { escapeMrkdwn } from "../../Utils/slackText.js";

const CHANNEL_HELP = "Add the bot to that channel first (type /invite @OurPulse in it), then save again";
const SOMETHING_WRONG = "Something went wrong 😕 Nothing was saved. Please try again.";

// ---------------------------------------------------------------------------
// 1) صفحة Home
// ---------------------------------------------------------------------------

/** يبني صفحة Home للشخص ده وينشرها (views.publish). كل شخص بيشوف صفحة على مقاسه */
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
  await client.views.publish({ user_id: userId, view });
};

/** Slack بيبعت app_home_opened لما حد يفتح صفحة البوت (تاب Home أو تاب Messages) */
export const onHomeOpened = async ({ event, client, logger }) => {
  if (event.tab !== "home") return; // تاب Messages: مفيش حاجة نعرضها
  try {
    await publishHome(client, event.user);
  } catch (err) {
    logger.error("Could not publish the Home tab:", err);
  }
};

/** بعد أي تعديل: الصفحة تتحدّث. لو فشلت، التعديل نفسه اتحفظ، فبنكتبها في الـ log بس */
const refreshHome = (client, userId, logger) =>
  publishHome(client, userId).catch((err) => logger.warn(`Could not refresh the Home tab: ${err.message}`));

/** /ourpulse settings: لينك لصفحة Home */
export const showSettingsLink = async ({ command, respond }) => {
  // deep link بتاع Slack: بيفتح صفحة البوت على تاب Home على طول
  const url = `slack://app?team=${command.team_id}&id=${command.api_app_id}&tab=home`;
  await respond(
    `⚙️ Teams and settings live on the OurPulse *Home* tab: <${url}|open it here>, or click *OurPulse* under *Apps* in the sidebar.`,
  );
};

// ---------------------------------------------------------------------------
// 2) الزراير في صفحة Home
// ---------------------------------------------------------------------------

/** التيم موجود؟ والشخص يقدر يعدّله؟ ← { team } أو { error } */
async function loadTeamForManager(client, userId, teamId) {
  const team = await findTeamById(teamId);
  if (!team) return { error: "This team no longer exists 🤷" };
  if (!(await canManageTeam(client, userId, team))) {
    return { error: `🔒 Only workspace admins and *${escapeMrkdwn(team.name)}* team leads can change this team` };
  }
  return { team };
}

/**
 * زرار على تيم معين (Settings أو Questions أو Members): نتأكد من الصلاحية، ونفتح الفورم.
 * الزرار بيظهر بس للي يقدر يعدّل، بس **بنتأكد تاني هنا**: الصلاحية بتتشيّك عند السيرفر دايماً
 */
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

/** "Join a team": نفس فورم "اختار التيم" بتاع /ourpulse join */
export const onJoinClick = async ({ ack, body, client }) => {
  await ack();
  const teams = await listTeams();
  const otherTeams = teams.filter((team) => !team.members.includes(body.user.id));
  const view = otherTeams.length > 0
    ? buildPickTeamModal(otherTeams, "Choose the team you want to join, then write its standup:")
    : buildNoticeModal("You're already in every team 😄");
  await client.views.open({ trigger_id: body.trigger_id, view });
};

/** "New team": للأدمن بس */
export const openCreateTeam = async ({ ack, body, client }) => {
  await ack();
  const view = (await isWorkspaceAdmin(client, body.user.id))
    ? buildCreateTeamModal()
    : buildNoticeModal("🔒 Only workspace admins can create teams");
  await client.views.open({ trigger_id: body.trigger_id, view });
};

/** "Delete" (بعد ما Slack سأل "متأكد؟"): للأدمن بس */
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

// ---------------------------------------------------------------------------
// 3) الـ submit بتاع الفورمز
// ---------------------------------------------------------------------------
// كلهم نفس الترتيب: نتأكد من الصلاحية ← نقرا ونتحقق (errors جوه الفورم) ← ack ← نحفظ ← الصفحة تتحدّث.
// لو الصلاحية اتشالت والفورم مفتوح، الفورم بيتحول لرسالة (response_action: "update")

export const onTeamSettingsSubmit = async ({ ack, body, view, client, logger }) => {
  const userId = body.user.id;
  const { team, error } = await loadTeamForManager(client, userId, JSON.parse(view.private_metadata).teamId);
  if (error) return ack({ response_action: "update", view: buildNoticeModal(error) });

  const { fields, channelId, errors } = readTeamSettings(view);
  if (Object.keys(errors).length > 0) return ack({ response_action: "errors", errors });

  // channel جديدة؟ نجرّب نكتب فيها قبل ما نحفظ (زي /ourpulse link)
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
  // الـ leads بيتغيروا من الأدمن بس، حتى لو حد بعت الخانة دي من غير ما يكون أدمن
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

/** يحفظ، ولو فشل يقول للشخص (الفورم اتقفل خلاص)، وفي الآخر صفحة Home تتحدّث */
async function saveAndRefresh({ client, userId, logger, save }) {
  try {
    await save();
  } catch (err) {
    logger.error(err);
    await notifyUser(client, userId, SOMETHING_WRONG);
  }
  await refreshHome(client, userId, logger);
}
