import { Router } from "../../Utils/slackRouter.js";
import { showBlockers } from "./blocker.controller.js";

const router = Router();

router.command("blockers", showBlockers); // /ourpulse blockers [team]

export default router;
