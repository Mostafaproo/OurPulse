import { Router } from "../../Utils/slackRouter.js";
import { VIEW_IDS } from "./standup.views.js";
import { openStandup, openJoin, onPickTeamSubmit, onStandupSubmit } from "./standup.controller.js";

const router = Router();

 // Commands
 router.command("", openStandup); //   /ourpulse
 router.command("join", openJoin); //  /ourpulse join

 // Forms (when someone clicks submit)
 router.view(VIEW_IDS.pickTeam, onPickTeamSubmit); // "pick a team" → Next
 router.view(VIEW_IDS.standup, onStandupSubmit); //   standup form → Send

export default router;
