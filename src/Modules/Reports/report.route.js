import { Router } from "../../Utils/slackRouter.js";
import { adminOnly } from "../../Middlewares/admin.middleware.js";
import { reportNow } from "./report.controller.js";

const router = Router();

router.command("report", adminOnly, reportNow); // /ourpulse report <team>  (للأدمن)

export default router;
