// All the database work for reports
import ReportModel from "../../Database/Models/report.model.js";

/** "Claims" today's report before posting: a second claim hits the unique index (11000) → null (same idea as claimReminder) */
export const claimReport = async ({ team, day }) => {
  try {
    return await ReportModel.create({ team: team._id, day });
  } catch (err) {
    if (err.code === 11000) return null;
    throw err;
  }
};

export const findReport = (team, day) => ReportModel.findOne({ team: team._id, day }).lean();

export const markReportPosted = (id, { message, details, now = new Date() }) =>
  ReportModel.updateOne({ _id: id }, { $set: { status: "posted", message, details, postedAt: now, error: null } });

export const markReportFailed = (id, error) =>
  ReportModel.updateOne({ _id: id }, { $set: { status: "failed", error } });
