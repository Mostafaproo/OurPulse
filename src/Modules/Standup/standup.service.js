import StandupModel from "../../Database/Models/standup.model.js";
import { dayIn } from "../../Utils/day.js";

export const findTodayStandup = (team, userId, now = new Date()) =>
  StandupModel.findOne({ team: team._id, userId, day: dayIn(team.timezone, now) }).lean();

// upsert: the first save of the day creates the standup, later saves update it
export const saveTodayStandup = ({ team, userId, answers, now = new Date() }) =>
  StandupModel.findOneAndUpdate(
    { team: team._id, userId, day: dayIn(team.timezone, now) },
    { $set: { answers } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();

// In the order they were written
export const standupsOfDay = (team, day) =>
  StandupModel.find({ team: team._id, day }).sort({ createdAt: 1 }).lean();

export const usersWhoWrote = (team, day) => StandupModel.distinct("userId", { team: team._id, day });

export const setStandupMessage = (standupId, message) =>
  StandupModel.updateOne({ _id: standupId }, { $set: { message } });
