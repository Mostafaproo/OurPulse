// All the database work for teams lives here (controllers never touch the model directly)
import mongoose from "mongoose";
import TeamModel from "../../Database/Models/team.model.js";
import StandupModel from "../../Database/Models/standup.model.js";
import ReminderModel from "../../Database/Models/reminder.model.js";
import ReportModel from "../../Database/Models/report.model.js";
import { DEFAULT_SCHEDULE, DEFAULT_REPORT } from "../../config/defaults.js";

// lean() = returns a plain object, not a Mongoose document: lighter and faster, and we don't need save() on it
export const listTeams = () => TeamModel.find().sort({ name: 1 }).lean();

export const findTeamById = (id) => {
  if (!mongoose.isValidObjectId(id)) return null;
  return TeamModel.findById(id).lean();
};

export const findTeamByKey = (key) => TeamModel.findOne({ key: String(key).toLowerCase() }).lean();

/** Adds the user to the team. $addToSet = adds only if not already there (no duplicates even if called twice) */
export const addMember = (teamId, userId) => {
  if (!mongoose.isValidObjectId(teamId)) return null;
  return TeamModel.findByIdAndUpdate(
    teamId,
    { $addToSet: { members: userId } },
    { returnDocument: "after" }, // in Mongoose 9 the old new: true option is deprecated
  ).lean();
};

export const linkChannel = (teamId, channelId) =>
  TeamModel.findByIdAndUpdate(teamId, { $set: { channelId } }, { returnDocument: "after" }).lean();

/**
 * Updates fields on the team (from the step 5 forms). fields = { name, "schedule.time": "10:00", ... }
 * runValidators: the model's rules (the time format, the enums, the number of questions) are checked on the update
 */
export const updateTeam = (teamId, fields) => {
  if (!mongoose.isValidObjectId(teamId)) return null;
  return TeamModel.findByIdAndUpdate(teamId, { $set: fields }, { returnDocument: "after", runValidators: true }).lean();
};

/** A new team (create runs the validators and defaults). toObject = the same shape as lean() */
export const createTeam = async (data) => (await TeamModel.create(data)).toObject();

/**
 * Deletes the team and everything that belongs to it: standups, reminders and reports.
 * Returns how many of each were deleted (for the message telling the admin what was deleted)
 */
export const deleteTeamWithData = async (teamId) => {
  const [team, standups, reminders, reports] = await Promise.all([
    TeamModel.deleteOne({ _id: teamId }),
    StandupModel.deleteMany({ team: teamId }),
    ReminderModel.deleteMany({ team: teamId }),
    ReportModel.deleteMany({ team: teamId }),
  ]);
  return {
    team: team.deletedCount,
    standups: standups.deletedCount,
    reminders: reminders.deletedCount,
    reports: reports.deletedCount,
  };
};

/**
 * A small "migration": old teams in the database don't have the settings that were added later
 * (schedule from step 3, report from step 4, and leads from step 5).
 * We give them the defaults and leave any team that has settings as it is. Returns how many teams were updated for each one
 */
export const backfillTeamSettings = async () => {
  const schedule = await TeamModel.updateMany(
    { schedule: { $exists: false } },
    { $set: { schedule: { ...DEFAULT_SCHEDULE, days: [...DEFAULT_SCHEDULE.days] } } },
  );
  const report = await TeamModel.updateMany({ report: { $exists: false } }, { $set: { report: { ...DEFAULT_REPORT } } });
  const leads = await TeamModel.updateMany({ leads: { $exists: false } }, { $set: { leads: [] } });
  return { schedule: schedule.modifiedCount, report: report.modifiedCount, leads: leads.modifiedCount };
};

/** Creates only the teams that don't exist. Existing teams are never touched (so your changes to them aren't lost) */
export const seedTeams = async (teams) => {
  const created = [];
  for (const team of teams) {
    if (!(await TeamModel.exists({ key: team.key }))) {
      await TeamModel.create(team);
      created.push(team.key);
    }
  }
  return created;
};
