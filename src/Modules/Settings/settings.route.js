import { Router } from "../../Utils/slackRouter.js";
import { ACTIONS, VIEWS } from "./settings.views.js";
import {
  showSettingsLink,
  onHomeOpened,
  onJoinClick,
  openCreateTeam,
  openTeamSettings,
  openTeamQuestions,
  openTeamMembers,
  onDeleteTeam,
  onTeamSettingsSubmit,
  onQuestionsSubmit,
  onMembersSubmit,
  onCreateTeamSubmit,
} from "./settings.controller.js";

  const router = Router();

  // الأوامر
  router.command("settings", showSettingsLink); // /ourpulse settings ← لينك لصفحة Home

  // الـ events
  router.event("app_home_opened", onHomeOpened); // حد فتح صفحة البوت

  // الزراير في صفحة Home (الصلاحيات بتتشيّك جوه كل واحد)
  router.action(ACTIONS.join, onJoinClick);
  router.action(ACTIONS.create, openCreateTeam);
  router.action(ACTIONS.settings, openTeamSettings);
  router.action(ACTIONS.questions, openTeamQuestions);
  router.action(ACTIONS.members, openTeamMembers);
  router.action(ACTIONS.remove, onDeleteTeam);

  // الفورمز
  router.view(VIEWS.settings, onTeamSettingsSubmit);
  router.view(VIEWS.questions, onQuestionsSubmit);
  router.view(VIEWS.members, onMembersSubmit);
  router.view(VIEWS.create, onCreateTeamSubmit);

export default router;
