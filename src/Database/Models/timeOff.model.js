// Time off: "this person is off on this day" (step 6). It's about the person, not a team: off means off in every team
import mongoose from "mongoose";

const timeOffSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  },
  { timestamps: true },
);

// Once per person per day: clicking "Off today" twice changes nothing
timeOffSchema.index({ userId: 1, day: 1 }, { unique: true });

const TimeOffModel = mongoose.model("TimeOff", timeOffSchema);
export default TimeOffModel;
