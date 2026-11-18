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

  // Commands
  router.command("settings", showSettingsLink); // /ourpulse settings → a link to the Home tab

  // Events
  router.event("app_home_opened", onHomeOpened); // someone opened the bot's page

  // Buttons on the Home tab (each one checks permissions itself)
  router.action(ACTIONS.join, onJoinClick);
  router.action(ACTIONS.create, openCreateTeam);
  router.action(ACTIONS.settings, openTeamSettings);
  router.action(ACTIONS.questions, openTeamQuestions);
  router.action(ACTIONS.members, openTeamMembers);
  router.action(ACTIONS.remove, onDeleteTeam);

  // Forms
  router.view(VIEWS.settings, onTeamSettingsSubmit);
  router.view(VIEWS.questions, onQuestionsSubmit);
  router.view(VIEWS.members, onMembersSubmit);
  router.view(VIEWS.create, onCreateTeamSubmit);

export default router;
