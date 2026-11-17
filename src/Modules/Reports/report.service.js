// كل الكلام مع الـ database عن الملخصات
import ReportModel from "../../Database/Models/report.model.js";

/**
 * "نحجز" ملخص النهارده قبل ما ننشره. لو اتحجز قبل كده، الـ unique index بيرفض (11000) ونرجّع null.
 * نفس فكرة claimReminder: اللي يحجز الأول هو اللي ينشر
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
