import { Router } from "../../Utils/slackRouter.js";
import { teamManagerOnly } from "../../Middlewares/permission.middleware.js";
import { showTeams, linkTeamChannel } from "./team.controller.js";

const router = Router();

router.command("teams", showTeams); //                 /ourpulse teams
router.command("link", teamManagerOnly, linkTeamChannel); // /ourpulse link <team>  (admins and the lead)

export default router;
