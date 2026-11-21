import { Router } from "../../Utils/slackRouter.js";
import { teamManagerOnly } from "../../Middlewares/permission.middleware.js";
import { weeklyNow } from "./weekly.controller.js";

const router = Router();

router.command("weekly", teamManagerOnly, weeklyNow); // /ourpulse weekly <team>  (admins and the lead)

export default router;
