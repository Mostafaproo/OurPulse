// كل الكلام مع الـ database عن الطوابير
import StandupModel from "../../Database/Models/standup.model.js";
import { dayIn } from "../../Utils/day.js";

/** طابور الشخص ده النهارده (بتوقيت التيم)، أو null */
export const findTodayStandup = (team, userId, now = new Date()) =>
  StandupModel.findOne({ team: team._id, userId, day: dayIn(team.timezone, now) }).lean();

/**
 * upsert = update لو موجود، insert لو مش موجود، في عملية واحدة.
 * أول مرة في اليوم: بيعمل document جديد. التانية: بيعدّل نفس الـ document
 */
export const saveTodayStandup = ({ team, userId, answers, now = new Date() }) =>
  StandupModel.findOneAndUpdate(
    { team: team._id, userId, day: dayIn(team.timezone, now) },
    { $set: { answers } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();

/** كل طوابير التيم في اليوم ده، بترتيب الكتابة (للملخص) */
export const standupsOfDay = (team, day) =>
  StandupModel.find({ team: team._id, day }).sort({ createdAt: 1 }).lean();

/** مين كتب طابور التيم ده في اليوم ده (array من user IDs) */
export const usersWhoWrote = (team, day) => StandupModel.distinct("userId", { team: team._id, day });

/** يحفظ مكان رسالة الطابور في Slack */
export const setStandupMessage = (standupId, message) =>
  StandupModel.updateOne({ _id: standupId }, { $set: { message } });
