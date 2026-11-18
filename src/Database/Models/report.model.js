// Report: "this team's standup report, for this day, was posted here"
import mongoose from "mongoose";

const messageRefSchema = new mongoose.Schema(
  {
    channel: { type: String, required: true },
    ts: { type: String, required: true },
  },
  { _id: false },
);

const reportSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    // posting → posted, or failed (with the reason in error)
    status: { type: String, enum: ["posting", "posted", "failed"], default: "posting" },
    error: { type: String, default: null },
    // Where are the details? thread = replies under the report message. byPerson and byQuestion = inside the report message.
    // none = no details (async: each standup was posted on its own)
    details: { type: String, enum: ["thread", "byPerson", "byQuestion", "none"], default: "none" },
    message: { type: messageRefSchema, default: null }, // the report message, so we can update it if someone writes late
    postedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Only one report per team per day (same idea as reminders: claim first, then post)
reportSchema.index({ team: 1, day: 1 }, { unique: true });

const ReportModel = mongoose.model("Report", reportSchema);
export default ReportModel;
