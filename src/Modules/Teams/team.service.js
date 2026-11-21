// All the database work for teams lives here (controllers never touch the model directly)
import mongoose from "mongoose";
import TeamModel from "../../Database/Models/team.model.js";
import StandupModel from "../../Database/Models/standup.model.js";
import ReminderModel from "../../Database/Models/reminder.model.js";
import ReportModel from "../../Database/Models/report.model.js";
import WeeklyReportModel from "../../Database/Models/weeklyReport.model.js";
import { DEFAULT_SCHEDULE, DEFAULT_REPORT, DEFAULT_WEEKLY } from "../../config/defaults.js";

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

/** Updates team fields (from the step 5 forms), e.g. { name, "schedule.time": "10:00" }; runValidators applies the model's rules */
export const updateTeam = (teamId, fields) => {
  if (!mongoose.isValidObjectId(teamId)) return null;
  return TeamModel.findByIdAndUpdate(teamId, { $set: fields }, { returnDocument: "after", runValidators: true }).lean();
};

/** A new team (create runs the validators and defaults). toObject = the same shape as lean() */
export const createTeam = async (data) => (await TeamModel.create(data)).toObject();

/** Deletes the team with its standups, reminders and reports (daily and weekly); returns how many of each (for the admin's message) */
export const deleteTeamWithData = async (teamId) => {
  const [team, standups, reminders, reports] = await Promise.all([
    TeamModel.deleteOne({ _id: teamId }),
    StandupModel.deleteMany({ team: teamId }),
    ReminderModel.deleteMany({ team: teamId }),
    ReportModel.deleteMany({ team: teamId }),
    WeeklyReportModel.deleteMany({ team: teamId }),
  ]);
  return {
    team: team.deletedCount,
    standups: standups.deletedCount,
    reminders: reminders.deletedCount,
    reports: reports.deletedCount,
  };
};

/** A small "migration": gives old teams the defaults for settings added later (schedule, report, leads, weekly),
 * leaving set ones alone. Returns how many teams were updated for each */
export const backfillTeamSettings = async () => {
  const schedule = await TeamModel.updateMany(
    { schedule: { $exists: false } },
    { $set: { schedule: { ...DEFAULT_SCHEDULE, days: [...DEFAULT_SCHEDULE.days] } } },
  );
  const report = await TeamModel.updateMany({ report: { $exists: false } }, { $set: { report: { ...DEFAULT_REPORT } } });
  const leads = await TeamModel.updateMany({ leads: { $exists: false } }, { $set: { leads: [] } });
  const weekly = await TeamModel.updateMany({ weekly: { $exists: false } }, { $set: { weekly: { ...DEFAULT_WEEKLY } } });
  return {
    schedule: schedule.modifiedCount,
    report: report.modifiedCount,
    leads: leads.modifiedCount,
    weekly: weekly.modifiedCount,
  };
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
