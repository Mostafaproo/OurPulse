// All the database work for standups
import StandupModel from "../../Database/Models/standup.model.js";
import { dayIn } from "../../Utils/day.js";

/** This person's standup for today (in the team's timezone), or null */
export const findTodayStandup = (team, userId, now = new Date()) =>
  StandupModel.findOne({ team: team._id, userId, day: dayIn(team.timezone, now) }).lean();

/** upsert: the first save of the day inserts a new document, later saves update the same one */
export const saveTodayStandup = ({ team, userId, answers, now = new Date() }) =>
  StandupModel.findOneAndUpdate(
    { team: team._id, userId, day: dayIn(team.timezone, now) },
    { $set: { answers } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();

/** All the team's standups for that day, in the order they were written (for the report) */
export const standupsOfDay = (team, day) =>
  StandupModel.find({ team: team._id, day }).sort({ createdAt: 1 }).lean();

/** The team's standups between two days (both included), for the blockers (step 6) */
export const standupsBetween = (team, from, to) =>
  StandupModel.find({ team: team._id, day: { $gte: from, $lte: to } }).sort({ day: 1, createdAt: 1 }).lean();

/** One page of history, newest first (step 6): { standups, total, hasMore }. userId = null → everyone */
export async function findHistory({ team, userId, from, to, page, pageSize }) {
  const filter = { team: team._id, day: { $gte: from, $lte: to }, ...(userId && { userId }) };
  const [standups, total] = await Promise.all([
    StandupModel.find(filter).sort({ day: -1, createdAt: 1 }).skip(page * pageSize).limit(pageSize).lean(),
    StandupModel.countDocuments(filter),
  ]);
  return { standups, total, hasMore: (page + 1) * pageSize < total };
}

/** Who wrote this team's standup on that day (an array of user IDs) */
export const usersWhoWrote = (team, day) => StandupModel.distinct("userId", { team: team._id, day });

/** Saves where the standup message is in Slack */
export const setStandupMessage = (standupId, message) =>
  StandupModel.updateOne({ _id: standupId }, { $set: { message } });
