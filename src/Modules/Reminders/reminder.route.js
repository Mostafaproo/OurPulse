import { Router } from "../../Utils/slackRouter.js";
import { teamManagerOnly } from "../../Middlewares/permission.middleware.js";
import { OPEN_STANDUP_ACTION } from "./reminder.views.js";
import { remindNow, onOpenStandupClick } from "./reminder.controller.js";

const router = Router();

// الأوامر
router.command("remind", teamManagerOnly, remindNow); // /ourpulse remind <team>  (للأدمن والـ lead)

// الزراير
router.action(OPEN_STANDUP_ACTION, onOpenStandupClick); // "✍️ اكتب الطابور" في رسالة التذكير

export default router;
