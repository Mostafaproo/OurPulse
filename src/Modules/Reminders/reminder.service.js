import ReminderModel from "../../Database/Models/reminder.model.js";

// Claim the reminder before sending it. A second claim hits the unique index (error 11000) and gets null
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

// userId → { first, followUp, manual }: when each kind was sent to them that day
export const remindersByUser = async (team, day) => {
  const reminders = await ReminderModel.find({ team: team._id, day }).lean();
  const byUser = new Map();
  for (const reminder of reminders) {
    if (!byUser.has(reminder.userId)) byUser.set(reminder.userId, {});
    byUser.get(reminder.userId)[reminder.kind] = reminder.sentAt;
  }
  return byUser;
};

// Reminders that still show the button
export const openRemindersOf = (team, userId, day) =>
  ReminderModel.find({ team: team._id, userId, day, status: "sent" }).lean();
