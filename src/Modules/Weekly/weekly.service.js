// All the database work for weekly summaries (same claim-then-post idea as the daily report)
import WeeklyReportModel from "../../Database/Models/weeklyReport.model.js";

/** "Claims" this week's summary before posting: a second claim hits the unique index (11000) → null */
export const claimWeekly = async ({ team, week }) => {
  try {
    return await WeeklyReportModel.create({ team: team._id, week });
  } catch (err) {
    if (err.code === 11000) return null;
    throw err;
  }
};

export const findWeekly = (team, week) => WeeklyReportModel.findOne({ team: team._id, week }).lean();

export const markWeeklyPosted = (id, { message, now = new Date() }) =>
  WeeklyReportModel.updateOne({ _id: id }, { $set: { status: "posted", message, postedAt: now, error: null } });

export const markWeeklyFailed = (id, error) =>
  WeeklyReportModel.updateOne({ _id: id }, { $set: { status: "failed", error } });
