// Team: its name, channel, questions, members and reminder times
import mongoose from "mongoose";
import { isValidTimeZone } from "../../Utils/day.js";
import { DEFAULT_SCHEDULE, DEFAULT_REPORT, DEFAULT_WEEKLY } from "../../config/defaults.js";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // "HH:mm"

const questionSchema = new mongoose.Schema(
  {
    // key is fixed and never changes (yesterday / today / blockers): answers are linked to it
    key: { type: String, required: true, match: /^[a-z0-9_]+$/ },
    // label can change at any time (it's what shows in the form)
    label: { type: String, required: true, maxlength: 150 },
    placeholder: { type: String, maxlength: 150 },
    optional: { type: Boolean, default: false },
    // highlight = an important answer, marked with ⚠️ (like "Is anything blocking you?")
    highlight: { type: Boolean, default: false },
  },
  { _id: false },
);

// Reminder times (step 3)
const scheduleSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: DEFAULT_SCHEDULE.enabled },
    days: {
      type: [Number],
      default: () => [...DEFAULT_SCHEDULE.days], // a function: each team gets its own copy of the array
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

// Daily report (step 4)
const reportSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: DEFAULT_REPORT.enabled },
    mode: { type: String, enum: ["summary", "async"], default: DEFAULT_REPORT.mode },
    time: { type: String, default: DEFAULT_REPORT.time, match: TIME },
    style: { type: String, enum: ["thread", "byPerson", "byQuestion"], default: DEFAULT_REPORT.style },
  },
  { _id: false },
);

// Weekly summary (step 6)
const weeklySchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: DEFAULT_WEEKLY.enabled },
    day: { type: Number, default: DEFAULT_WEEKLY.day, min: 0, max: 6 },
    time: { type: String, default: DEFAULT_WEEKLY.time, match: TIME },
  },
  { _id: false },
);

const teamSchema = new mongoose.Schema(
  {
    // key = the name typed in commands: /ourpulse link backend
    key: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9-]+$/ },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    // the channel where standups are posted (set with /ourpulse link)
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
    // Slack user IDs (U0...). A person can be in more than one team
    members: { type: [String], default: [] },
    // leads: can edit this team only (step 5). They don't have to be members
    leads: { type: [String], default: [] },
    // default: () => ({}) = an empty subdocument, and Mongoose fills it with the defaults above
    schedule: { type: scheduleSchema, default: () => ({}) },
    report: { type: reportSchema, default: () => ({}) },
    weekly: { type: weeklySchema, default: () => ({}) },
  },
  { timestamps: true },
);

// "the teams this user is in" = a query on members, so it needs an index (a multikey index on an array)
teamSchema.index({ members: 1 });

const TeamModel = mongoose.model("Team", teamSchema);
export default TeamModel;
