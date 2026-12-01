import mongoose from "mongoose";
import { messageRefSchema } from "./messageRef.schema.js";

const reminderSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    userId: { type: String, required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    kind: { type: String, enum: ["first", "followUp", "manual"], required: true }, // manual = /ourpulse remind
    // Taken from the tick's clock, not createdAt, so tests with a fake clock get the right times
    sentAt: { type: Date, required: true },
    status: { type: String, enum: ["sending", "sent", "failed", "answered"], default: "sending" },
    error: { type: String, default: null },
    message: { type: messageRefSchema, default: null }, // to remove the button once they write
    sentBy: { type: String, default: null }, // who sent a manual reminder
  },
  { timestamps: true },
);

// What stops duplicates: one reminder of each kind per person, team and day,
// even if two ticks or two copies of the bot try at the same moment
reminderSchema.index({ team: 1, userId: 1, day: 1, kind: 1 }, { unique: true });

const ReminderModel = mongoose.model("Reminder", reminderSchema);
export default ReminderModel;
