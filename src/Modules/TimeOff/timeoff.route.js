import { Router } from "../../Utils/slackRouter.js";
import { OFF_TODAY_ACTION, NOT_OFF_ACTION } from "../Reminders/reminder.views.js";
import { onOffTodayClick, onNotOffClick } from "./timeoff.controller.js";

const router = Router();

// Buttons (step 6): in the reminder message and on the Home tab
router.action(OFF_TODAY_ACTION, onOffTodayClick); // 🏖️ Off today
router.action(NOT_OFF_ACTION, onNotOffClick); //    ↩️ Not off after all

export default router;
