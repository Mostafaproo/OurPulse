import { Router } from "../../Utils/slackRouter.js";
import { adminOnly } from "../../Middlewares/admin.middleware.js";
import { showTeams, linkTeamChannel } from "./team.controller.js";

const router = Router();

router.command("teams", showTeams); //                 /ourpulse teams
router.command("link", adminOnly, linkTeamChannel); // /ourpulse link <team>  (للأدمن)

export default router;
