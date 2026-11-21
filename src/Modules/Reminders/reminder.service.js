// All the database work for reminders
import ReminderModel from "../../Database/Models/reminder.model.js";

/** "Claims" the reminder before sending: a second claim hits the unique index (11000) → null, so only one sender wins */
export const claimReminder = async ({ team, userId, day, kind, sentBy = null, now = new Date() }) => {
  try {
    return await ReminderModel.create({ team: team._id, userId, day, kind, sentBy, sentAt: now });
  } catch (err) {
    if (err.code === 11000) return null;
    throw err;
  }
};

export const markReminderSent = (id, message) =>
  ReminderModel.updateOne({ _id: id }, { $set: { status: "sent", message } });

export const markReminderFailed = (id, error) =>
  ReminderModel.updateOne({ _id: id }, { $set: { status: "failed", error } });

export const markReminderAnswered = (id) =>
  ReminderModel.updateOne({ _id: id }, { $set: { status: "answered" } });

export const markReminderOff = (id) => ReminderModel.updateOne({ _id: id }, { $set: { status: "off" } });

/** userId → { first, followUp, manual }: when each reminder was sent to them today */
export const remindersByUser = async (team, day) => {
  const reminders = await ReminderModel.find({ team: team._id, day }).lean();
  const byUser = new Map();
  for (const reminder of reminders) {
    if (!byUser.has(reminder.userId)) byUser.set(reminder.userId, {});
    byUser.get(reminder.userId)[reminder.kind] = reminder.sentAt;
  }
  return byUser;
};

/** Reminders that still have a button (sent, and the person hasn't written yet) */
export const openRemindersOf = (team, userId, day) =>
  ReminderModel.find({ team: team._id, userId, day, status: "sent" }).lean();
