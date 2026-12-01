import { Router } from "../../Utils/slackRouter.js";
import { teamManagerOnly } from "../../Middlewares/permission.middleware.js";
import { OPEN_STANDUP_ACTION } from "./reminder.views.js";
import { remindNow, onOpenStandupClick } from "./reminder.controller.js";

const router = Router();

router.command("remind", teamManagerOnly, remindNow);
router.action(OPEN_STANDUP_ACTION, onOpenStandupClick);

export default router;
