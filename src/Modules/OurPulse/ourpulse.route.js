import { Router } from "../../Utils/slackRouter.js";
import { showHelp, showWhoAmI } from "./ourpulse.controller.js";

const router = Router();

router.command("help", showHelp);
router.command("whoami", showWhoAmI);

export default router;
