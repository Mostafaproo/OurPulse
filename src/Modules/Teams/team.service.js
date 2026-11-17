// كل الكلام مع الـ database عن التيمات هنا (الـ controllers مبتلمسش الـ model مباشرة)
import mongoose from "mongoose";
import TeamModel from "../../Database/Models/team.model.js";
import { DEFAULT_SCHEDULE, DEFAULT_REPORT } from "../../config/defaults.js";

// lean() = يرجّع object عادي مش Mongoose document: أخف وأسرع، وإحنا مش محتاجين save() عليه
export const listTeams = () => TeamModel.find().sort({ name: 1 }).lean();

export const findTeamById = (id) => {
  if (!mongoose.isValidObjectId(id)) return null;
  return TeamModel.findById(id).lean();
};

export const findTeamByKey = (key) => TeamModel.findOne({ key: String(key).toLowerCase() }).lean();

/** يضيف المستخدم للتيم. $addToSet = يضيفه بس لو مش موجود (مفيش تكرار حتى لو اتنادت مرتين) */
export const addMember = (teamId, userId) => {
  if (!mongoose.isValidObjectId(teamId)) return null;
  return TeamModel.findByIdAndUpdate(
    teamId,
    { $addToSet: { members: userId } },
    { returnDocument: "after" }, // في Mongoose 9 الـ option القديم new: true بقى deprecated
  ).lean();
};

export const linkChannel = (teamId, channelId) =>
  TeamModel.findByIdAndUpdate(teamId, { $set: { channelId } }, { returnDocument: "after" }).lean();

/**
 * "migration" صغير: التيمات القديمة ملهاش الإعدادات اللي اتضافت بعدها في الـ database
 * (schedule من الخطوة 3، و report من الخطوة 4). نحطلها الافتراضي، ونسيب أي تيم عنده إعدادات زي ما هو.
 * بيرجّع عدد التيمات اللي اتعدلت في كل واحدة
 */
export const backfillTeamSettings = async () => {
  const schedule = await TeamModel.updateMany(
    { schedule: { $exists: false } },
    { $set: { schedule: { ...DEFAULT_SCHEDULE, days: [...DEFAULT_SCHEDULE.days] } } },
  );
  const report = await TeamModel.updateMany({ report: { $exists: false } }, { $set: { report: { ...DEFAULT_REPORT } } });
  return { schedule: schedule.modifiedCount, report: report.modifiedCount };
};

/** يعمل التيمات اللي مش موجودة بس. أي تيم موجود مبيتلمسش (عشان تعديلاتك عليه متضيعش) */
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
