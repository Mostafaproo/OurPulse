// كل الكلام مع الـ database عن التذكيرات
import ReminderModel from "../../Database/Models/reminder.model.js";

/**
 * "نحجز" التذكير قبل ما نبعته. لو اتحجز قبل كده، الـ unique index بيرفض (11000) ونرجّع null.
 * ده اللي بيمنع التكرار: اللي يحجز الأول هو اللي يبعت
 */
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

/** userId ← { first, followUp, manual }: وقت كل تذكير اتبعتله النهارده */
export const remindersByUser = async (team, day) => {
  const reminders = await ReminderModel.find({ team: team._id, day }).lean();
  const byUser = new Map();
  for (const reminder of reminders) {
    if (!byUser.has(reminder.userId)) byUser.set(reminder.userId, {});
    byUser.get(reminder.userId)[reminder.kind] = reminder.sentAt;
  }
  return byUser;
};

/** التذكيرات اللي لسه فيها زرار (اتبعتت والشخص لسه مكتبش) */
export const openRemindersOf = (team, userId, day) =>
  ReminderModel.find({ team: team._id, userId, day, status: "sent" }).lean();
