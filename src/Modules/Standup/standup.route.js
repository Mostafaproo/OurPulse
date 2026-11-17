import { Router } from "../../Utils/slackRouter.js";
import { VIEW_IDS } from "./standup.views.js";
import { openStandup, openJoin, onPickTeamSubmit, onStandupSubmit } from "./standup.controller.js";

const router = Router();

 // الأوامر
 router.command("", openStandup); //   /ourpulse
 router.command("join", openJoin); //  /ourpulse join

 // الفورمز (لما حد يدوس submit)
 router.view(VIEW_IDS.pickTeam, onPickTeamSubmit); // "اختار التيم" ← التالي
 router.view(VIEW_IDS.standup, onStandupSubmit); //   فورم الطابور ← ابعت

export default router;
