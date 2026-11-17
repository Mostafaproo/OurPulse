// التذكير: "بعتنا للشخص ده تذكير من النوع ده، لطابور التيم ده، في اليوم ده"
import mongoose from "mongoose";

const messageRefSchema = new mongoose.Schema(
  {
    channel: { type: String, required: true },
    ts: { type: String, required: true },
  },
  { _id: false },
);

const reminderSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    userId: { type: String, required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    // first = الأول في الميعاد، followUp = التاني، manual = من الأدمن بـ /ourpulse remind
    kind: { type: String, enum: ["first", "followUp", "manual"], required: true },
    // وقت التذكير من **نفس الساعة** اللي الـ tick بيستخدمها (مش createdAt):
    // كده الحسابات متلخبطش لو الـ tick اشتغل بوقت تاني (زي الاختبارات)
    sentAt: { type: Date, required: true },
    // sending ← sent ← answered (كتب الطابور)، أو failed
    status: { type: String, enum: ["sending", "sent", "failed", "answered"], default: "sending" },
    error: { type: String, default: null }, // سبب الفشل (زي user_not_found)
    message: { type: messageRefSchema, default: null }, // رسالة التذكير، عشان نشيل الزرار بعد ما يكتب
    sentBy: { type: String, default: null }, // manual: الأدمن اللي بعته
  },
  { timestamps: true },
);

// أهم سطر في الخطوة 3: تذكير واحد بس من كل نوع، لكل شخص، لكل تيم، في اليوم.
// حتى لو الـ tick اشتغل مرتين، أو البوت اتعمله restart، أو فيه نسختين شغالين
reminderSchema.index({ team: 1, userId: 1, day: 1, kind: 1 }, { unique: true });

const ReminderModel = mongoose.model("Reminder", reminderSchema);
export default ReminderModel;
