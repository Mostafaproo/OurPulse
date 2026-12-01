import mongoose from "mongoose";
import { messageRefSchema } from "./messageRef.schema.js";

const answerSchema = new mongoose.Schema(
  {
    questionKey: { type: String, required: true },
    question: { type: String, required: true }, // a copy, so old answers still make sense if the question changes
    text: { type: String, default: "", maxlength: 3000 },
  },
  { _id: false },
);

const standupSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    userId: { type: String, required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // in the team's timezone (Utils/day.js)
    answers: { type: [answerSchema], default: [] },
    message: { type: messageRefSchema, default: null }, // so an edit updates the same Slack message
  },
  { timestamps: true },
);

// One standup per person, team and day: writing it again the same day updates it
standupSchema.index({ team: 1, userId: 1, day: 1 }, { unique: true });

const StandupModel = mongoose.model("Standup", standupSchema);
export default StandupModel;
