import { Router } from "../../Utils/slackRouter.js";
import { VIEW_IDS } from "./standup.views.js";
import { openStandup, openJoin, onPickTeamSubmit, onStandupSubmit } from "./standup.controller.js";

const router = Router();

router.command("", openStandup); // just /ourpulse
router.command("join", openJoin);

router.view(VIEW_IDS.pickTeam, onPickTeamSubmit);
router.view(VIEW_IDS.standup, onStandupSubmit);

export default router;
