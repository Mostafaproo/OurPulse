import mongoose from "mongoose";
import TeamModel from "../../Database/Models/team.model.js";
import StandupModel from "../../Database/Models/standup.model.js";
import ReminderModel from "../../Database/Models/reminder.model.js";
import ReportModel from "../../Database/Models/report.model.js";

// lean() returns plain objects: lighter than Mongoose documents, and we never call save() on them
export const listTeams = () => TeamModel.find().sort({ name: 1 }).lean();

export const findTeamById = (id) => (mongoose.isValidObjectId(id) ? TeamModel.findById(id).lean() : null);

export const findTeamByKey = (key) => TeamModel.findOne({ key: String(key).toLowerCase() }).lean();

const update = (teamId, change) =>
  mongoose.isValidObjectId(teamId)
    ? TeamModel.findByIdAndUpdate(teamId, change, { returnDocument: "after", runValidators: true }).lean()
    : null;

export const addMember = (teamId, userId) => update(teamId, { $addToSet: { members: userId } }); // no duplicates

export const linkChannel = (teamId, channelId) => update(teamId, { $set: { channelId } });

// fields can use dotted paths, e.g. { "schedule.time": "10:00" }
export const updateTeam = (teamId, fields) => update(teamId, { $set: fields });

export const createTeam = async (data) => (await TeamModel.create(data)).toObject(); // same shape as lean()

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

// Creates only the missing teams. Existing ones are never touched, so your changes stay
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
