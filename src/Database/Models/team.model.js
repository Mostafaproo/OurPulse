import mongoose from "mongoose";
import { isValidTimeZone } from "../../Utils/day.js";
import { DEFAULT_SCHEDULE, DEFAULT_REPORT } from "../../config/defaults.js";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // "HH:mm"

const questionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, match: /^[a-z0-9_]+$/ }, // never changes: answers point to it
    label: { type: String, required: true, maxlength: 150 },
    placeholder: { type: String, maxlength: 150 },
    optional: { type: Boolean, default: false },
    highlight: { type: Boolean, default: false }, // shown with ⚠️ in the report, like blockers
  },
  { _id: false },
);

const scheduleSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: DEFAULT_SCHEDULE.enabled },
    days: {
      type: [Number],
      default: () => [...DEFAULT_SCHEDULE.days], // a function, so each team gets its own array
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
    // The name used in commands: /ourpulse link backend
    key: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9-]+$/ },
    name: { type: String, required: true, trim: true, maxlength: 50 },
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
    members: { type: [String], default: [] }, // Slack user IDs. A person can be in more than one team
    leads: { type: [String], default: [] }, // can manage this team, without having to be members
    schedule: { type: scheduleSchema, default: () => ({}) }, // {} is filled with the defaults above
    report: { type: reportSchema, default: () => ({}) },
  },
  { timestamps: true },
);

const TeamModel = mongoose.model("Team", teamSchema);
export default TeamModel;
