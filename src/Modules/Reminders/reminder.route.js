import { Router } from "../../Utils/slackRouter.js";
import { teamManagerOnly } from "../../Middlewares/permission.middleware.js";
import { OPEN_STANDUP_ACTION } from "./reminder.views.js";
import { remindNow, onOpenStandupClick } from "./reminder.controller.js";

const router = Router();

// Commands
router.command("remind", teamManagerOnly, remindNow); // /ourpulse remind <team>  (admins and the lead)

// Buttons
router.action(OPEN_STANDUP_ACTION, onOpenStandupClick); // "✍️ Write standup" in the reminder message

export default router;
