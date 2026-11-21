import { Router } from "../../Utils/slackRouter.js";
import { HISTORY_ACTIONS } from "./history.views.js";
import { openHistory, onHistoryAction } from "./history.controller.js";

const router = Router();

// Commands
router.command("history", openHistory); // /ourpulse history [team]

// Inside the modal: every filter and the Newer/Older buttons → one handler that redraws it
for (const actionId of Object.values(HISTORY_ACTIONS)) router.action(actionId, onHistoryAction);

export default router;
