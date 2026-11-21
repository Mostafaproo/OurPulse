// All the database work for days off (step 6)
import TimeOffModel from "../../Database/Models/timeOff.model.js";

/** Marks them off for that day. Returns false if they already were (the unique index stops a second copy) */
export async function markOff(userId, day) {
  try {
    await TimeOffModel.create({ userId, day });
    return true;
  } catch (err) {
    if (err.code === 11000) return false;
    throw err;
  }
}

/** Not off any more (they wrote a standup, or clicked "Not off after all"). Returns true if they were off */
export async function clearOff(userId, day) {
  const { deletedCount } = await TimeOffModel.deleteOne({ userId, day });
  return deletedCount > 0;
}

/** Which of these people are off on that day → a Set of user IDs */
export async function offUsersOn(userIds, day) {
  if (userIds.length === 0) return new Set();
  return new Set(await TimeOffModel.distinct("userId", { userId: { $in: userIds }, day }));
}

/** userId → Set of the days they're off between two days (both included) */
export async function offDaysOf(userIds, from, to) {
  const entries = await TimeOffModel.find({ userId: { $in: userIds }, day: { $gte: from, $lte: to } }).lean();
  const byUser = new Map();
  for (const { userId, day } of entries) {
    if (!byUser.has(userId)) byUser.set(userId, new Set());
    byUser.get(userId).add(day);
  }
  return byUser;
}
