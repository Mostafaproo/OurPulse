import { Router } from "../../Utils/slackRouter.js";
import { teamManagerOnly } from "../../Middlewares/permission.middleware.js";
import { showTeams, linkTeamChannel } from "./team.controller.js";

const router = Router();

router.command("teams", showTeams);
router.command("link", teamManagerOnly, linkTeamChannel);

export default router;
