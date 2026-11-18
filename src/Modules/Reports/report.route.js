import { Router } from "../../Utils/slackRouter.js";
import { teamManagerOnly } from "../../Middlewares/permission.middleware.js";
import { reportNow } from "./report.controller.js";

const router = Router();

router.command("report", teamManagerOnly, reportNow); // /ourpulse report <team>  (admins and the lead)

export default router;
