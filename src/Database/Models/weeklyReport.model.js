// Weekly report: "this team's weekly summary, for the week ending on this day, was posted here" (step 6)
import mongoose from "mongoose";

const messageRefSchema = new mongoose.Schema(
  {
    channel: { type: String, required: true },
    ts: { type: String, required: true },
  },
  { _id: false },
);

const weeklyReportSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    week: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // the last day of the 7 days it covers
    status: { type: String, enum: ["posting", "posted", "failed"], default: "posting" },
    error: { type: String, default: null },
    message: { type: messageRefSchema, default: null },
    postedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// One summary per team per week: claim first, then post (same as reminders and the daily report)
weeklyReportSchema.index({ team: 1, week: 1 }, { unique: true });

const WeeklyReportModel = mongoose.model("WeeklyReport", weeklyReportSchema);
export default WeeklyReportModel;
