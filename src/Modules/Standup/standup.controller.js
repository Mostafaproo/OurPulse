// الطابور: فتح الفورم، واستلام الإجابات، والحفظ. النشر في الـ channel بقى في Reports (الخطوة 4)
import { listTeams, findTeamById, addMember } from "../Teams/team.service.js";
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

const NO_TEAMS = `No teams yet 🤷 An admin needs to run ${cmd("npm run seed")} first`;

// ---------------------------------------------------------------------------
// 1) الأوامر: بتفتح الفورم
// ---------------------------------------------------------------------------

/** /ourpulse: لو الشخص في تيم واحد يفتح الفورم على طول، غير كده يسأله الأول عن التيم */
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

  // trigger_id صالح 3 ثواني بس من ساعة ما الأمر اتكتب، فلازم نوصل هنا بسرعة
  await client.views.open({ trigger_id: command.trigger_id, view });
};

/** /ourpulse join: ينضم لتيم تاني (لو شغال مع أكتر من تيم) */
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

// ---------------------------------------------------------------------------
// 2) الـ submit بتاع الفورمز
// ---------------------------------------------------------------------------

/** اختار تيم: نضيفه للتيم، ونبدّل نفس الـ modal بفورم الطابور (response_action: "update") */
export const onPickTeamSubmit = async ({ ack, body, view }) => {
  const userId = body.user.id;
  const team = await addMember(readPickedTeamId(view), userId);
  if (!team) {
    return ack({ response_action: "errors", errors: { [TEAM_BLOCK]: "This team no longer exists, please choose another one" } });
  }

  const existing = await findTodayStandup(team, userId);
  await ack({ response_action: "update", view: buildStandupModal(team, existing) });
};

/** كتب الطابور وداس "ابعت" */
export const onStandupSubmit = async ({ ack, body, view, client, logger }) => {
  const userId = body.user.id;
  const { teamId } = JSON.parse(view.private_metadata);
  const team = await findTeamById(teamId);
  if (!team) {
    await ack();
    return notifyUser(client, userId, "This team was deleted 😕 Your standup was not saved");
  }

  // التحقق لازم يحصل قبل الـ ack: ده الوقت الوحيد اللي نقدر نعرض فيه errors جوه الفورم
  const { answers, errors } = readStandupAnswers(view, team);
  if (Object.keys(errors).length > 0) {
    return ack({ response_action: "errors", errors });
  }

  await ack(); // يقفل الـ modal. أي حاجة بعد كده المستخدم مش مستنيها

  let standup;
  let outcome;
  try {
    standup = await saveTodayStandup({ team, userId, answers });
    outcome = await publishStandup({ client, team, standup }); // في الـ channel، أو مستني الملخص
  } catch (err) {
    logger.error(err);
    return notifyUser(client, userId, `Something went wrong and your standup may not have been saved 😕 Please try again with ${cmd("/ourpulse")}`);
  }

  // رسايل التذكير اللي فيها زرار تتحول لـ ✅ (ولو مستني الملخص، تقوله هيتنشر إمتى).
  // لوحدها في catch: لو فشلت، الطابور نفسه اتحفظ، فمش هنقوله "حصلت مشكلة"
  const closed = await closeReminders({ client, logger, team, userId, day: standup.day, note: outcome.note }).catch(
    (err) => {
      logger.warn(`Could not close reminders: ${err.message}`);
      return 0;
    },
  );

  // الطابور مستني الملخص، ومفيش رسالة تذكير اتحولت لـ ✅ تقوله كده؟ نبعتله رسالة خاصة.
  // أول مرة في اليوم بس (createdAt = updatedAt)، مش مع كل تعديل
  const firstTimeToday = standup.createdAt.getTime() === standup.updatedAt.getTime();
  if (outcome.confirm && closed === 0 && firstTimeToday) {
    await notifyUser(client, userId, outcome.confirm);
  }

  // صفحة Home بتاعته تتحدّث: "⏳ Not posted yet" ← "✅ Posted today" (الخطوة 5)
  await publishHome(client, userId).catch((err) => logger.warn(`Could not refresh the Home tab: ${err.message}`));
};
