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

/** Who wrote this team's standup on that day (an array of user IDs) */
export const usersWhoWrote = (team, day) => StandupModel.distinct("userId", { team: team._id, day });

/** Saves where the standup message is in Slack */
export const setStandupMessage = (standupId, message) =>
  StandupModel.updateOne({ _id: standupId }, { $set: { message } });
