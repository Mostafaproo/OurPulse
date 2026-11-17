// كل الكلام مع الـ database عن التيمات هنا (الـ controllers مبتلمسش الـ model مباشرة)
import mongoose from "mongoose";
import TeamModel from "../../Database/Models/team.model.js";
import StandupModel from "../../Database/Models/standup.model.js";
import ReminderModel from "../../Database/Models/reminder.model.js";
import ReportModel from "../../Database/Models/report.model.js";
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
 * يعدّل حقول في التيم (من فورمز الخطوة 5). fields = { name, "schedule.time": "10:00", ... }
 * runValidators: نفس قواعد الـ model (الساعة، والـ enum، وعدد الأسئلة) بتتشيّك على التعديل
 */
export const updateTeam = (teamId, fields) => {
  if (!mongoose.isValidObjectId(teamId)) return null;
  return TeamModel.findByIdAndUpdate(teamId, { $set: fields }, { returnDocument: "after", runValidators: true }).lean();
};

/** تيم جديد (create بيشغّل الـ validators والـ defaults). toObject = نفس شكل lean() */
export const createTeam = async (data) => (await TeamModel.create(data)).toObject();

/**
 * يمسح التيم وكل حاجة بتاعته: الطوابير والتذكيرات والملخصات.
 * بيرجّع عدد اللي اتمسح من كل نوع (للرسالة اللي بتقول للأدمن اتمسح إيه)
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
 * "migration" صغير: التيمات القديمة ملهاش الإعدادات اللي اتضافت بعدها في الـ database
 * (schedule من الخطوة 3، و report من الخطوة 4، و leads من الخطوة 5).
 * نحطلها الافتراضي، ونسيب أي تيم عنده إعدادات زي ما هو. بيرجّع عدد التيمات اللي اتعدلت في كل واحدة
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
