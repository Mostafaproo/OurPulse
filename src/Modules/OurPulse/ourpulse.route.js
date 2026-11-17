import { Router } from "../../Utils/slackRouter.js";
import { showHelp, showWhoAmI } from "./ourpulse.controller.js";

const router = Router();

router.command("help", showHelp); //     /ourpulse help
router.command("whoami", showWhoAmI); // /ourpulse whoami

export default router;
