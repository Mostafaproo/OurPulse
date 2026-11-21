// Reminder: "we sent this person a reminder of this kind, for this team's standup, on this day"
import mongoose from "mongoose";

const messageRefSchema = new mongoose.Schema(
  {
    channel: { type: String, required: true },
    ts: { type: String, required: true },
  },
  { _id: false },
);

const reminderSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    userId: { type: String, required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    // first = the first one, at the set time; followUp = the second; manual = sent by an admin with /ourpulse remind
    kind: { type: String, enum: ["first", "followUp", "manual"], required: true },
    // The reminder time comes from **the same clock** the tick uses (not createdAt):
    // so the math stays right when the tick runs with a different time (like in tests)
    sentAt: { type: Date, required: true },
    // sending → sent → answered (wrote the standup) or off (took the day off), or failed
    status: { type: String, enum: ["sending", "sent", "failed", "answered", "off"], default: "sending" },
    error: { type: String, default: null }, // why it failed (like user_not_found)
    message: { type: messageRefSchema, default: null }, // the reminder message, so we can remove the button after they write
    sentBy: { type: String, default: null }, // manual: the admin who sent it
  },
  { timestamps: true },
);

// The most important line in step 3: only one reminder of each kind, per person, per team, per day.
// Even if the tick runs twice, the bot restarts, or two copies are running
reminderSchema.index({ team: 1, userId: 1, day: 1, kind: 1 }, { unique: true });

const ReminderModel = mongoose.model("Reminder", reminderSchema);
export default ReminderModel;
