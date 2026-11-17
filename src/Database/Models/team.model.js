// التيم: اسمه، والـ channel بتاعته، وأسئلته، وأعضاءه، ومواعيد التذكير
import mongoose from "mongoose";
import { isValidTimeZone } from "../../Utils/day.js";
import { DEFAULT_SCHEDULE, DEFAULT_REPORT } from "../../config/defaults.js";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // "HH:mm"

const questionSchema = new mongoose.Schema(
  {
    // key ثابت مبيتغيرش (yesterday / today / blockers): الإجابات بتتربط بيه
    key: { type: String, required: true, match: /^[a-z0-9_]+$/ },
    // label ممكن يتغير في أي وقت (ده اللي بيظهر في الفورم)
    label: { type: String, required: true, maxlength: 150 },
    placeholder: { type: String, maxlength: 150 },
    optional: { type: Boolean, default: false },
    // highlight = إجابة مهمة تتعلّم بـ ⚠️ (زي "فيه حاجة معطلاك؟")
    highlight: { type: Boolean, default: false },
  },
  { _id: false },
);

// مواعيد التذكير (الخطوة 3)
const scheduleSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: DEFAULT_SCHEDULE.enabled },
    days: {
      type: [Number],
      default: () => [...DEFAULT_SCHEDULE.days], // function: كل تيم ياخد نسخة لوحده من الـ array
      validate: {
        validator: (days) => days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6),
        message: "Days must be 0 (Sunday) to 6 (Saturday)",
      },
    },
    time: { type: String, default: DEFAULT_SCHEDULE.time, match: TIME },
    followUpAfterMinutes: { type: Number, default: DEFAULT_SCHEDULE.followUpAfterMinutes, min: 0, max: 600 },
  },
  { _id: false },
);

// الملخص اليومي (الخطوة 4)
const reportSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: DEFAULT_REPORT.enabled },
    mode: { type: String, enum: ["summary", "async"], default: DEFAULT_REPORT.mode },
    time: { type: String, default: DEFAULT_REPORT.time, match: TIME },
    style: { type: String, enum: ["thread", "byPerson", "byQuestion"], default: DEFAULT_REPORT.style },
  },
  { _id: false },
);

const teamSchema = new mongoose.Schema(
  {
    // key = الاسم اللي بيتكتب في الأوامر: /ourpulse link backend
    key: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9-]+$/ },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    // الـ channel اللي الطابور بيتنشر فيها (بتتحدد بـ /ourpulse link)
    channelId: { type: String, default: null },
    timezone: {
      type: String,
      default: "Africa/Cairo",
      validate: { validator: isValidTimeZone, message: "Invalid timezone: {VALUE}" },
    },
    questions: {
      type: [questionSchema],
      validate: { validator: (list) => list.length >= 1 && list.length <= 10, message: "A team needs 1 to 10 questions" },
    },
    // Slack user IDs (U0...). الشخص ممكن يبقى في أكتر من تيم
    members: { type: [String], default: [] },
    // الـ leads: يقدروا يعدّلوا التيم ده بس (الخطوة 5). مش لازم يبقوا من الأعضاء
    leads: { type: [String], default: [] },
    // default: () => ({}) = subdocument فاضي، و Mongoose بيملاه بالـ defaults اللي فوق
    schedule: { type: scheduleSchema, default: () => ({}) },
    report: { type: reportSchema, default: () => ({}) },
  },
  { timestamps: true },
);

// "التيمات اللي فيها المستخدم ده" = query على members، فمحتاجة index (multikey index على array)
teamSchema.index({ members: 1 });

const TeamModel = mongoose.model("Team", teamSchema);
export default TeamModel;
