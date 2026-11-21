// Standup: one person's answers, for one team, on one day
import mongoose from "mongoose";

const answerSchema = new mongoose.Schema(
  {
    questionKey: { type: String, required: true },
    // A copy of the question text at answer time: if the question changes later, old answers still make sense
    question: { type: String, required: true },
    text: { type: String, default: "", maxlength: 3000 },
  },
  { _id: false },
);

// Where the standup message is in Slack, so an edit updates the same message instead of posting it again
const messageRefSchema = new mongoose.Schema(
  {
    channel: { type: String, required: true },
    ts: { type: String, required: true }, // ts = the message ID in Slack
  },
  { _id: false },
);

const standupSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    userId: { type: String, required: true },
    // "2026-11-16" in the team's timezone (not a Date): see Utils/day.js
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    answers: { type: [answerSchema], default: [] },
    message: { type: messageRefSchema, default: null },
  },
  { timestamps: true },
);

// Only one standup per (team + person + day). Writing it again the same day updates it instead of adding another
standupSchema.index({ team: 1, userId: 1, day: 1 }, { unique: true });
// History, the weekly summary and the stats ask for "this team, between two days" (step 6)
standupSchema.index({ team: 1, day: -1 });

const StandupModel = mongoose.model("Standup", standupSchema);
export default StandupModel;
