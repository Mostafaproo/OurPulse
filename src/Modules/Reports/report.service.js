// All the database work for reports
import ReportModel from "../../Database/Models/report.model.js";

/**
 * "Claims" today's report before posting it. If it was already claimed, the unique index rejects it (11000) and we return null.
 * Same idea as claimReminder: whoever claims first is the one who posts
 */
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
