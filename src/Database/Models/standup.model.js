// الطابور: إجابات شخص واحد، لتيم واحد، في يوم واحد
import mongoose from "mongoose";

const answerSchema = new mongoose.Schema(
  {
    questionKey: { type: String, required: true },
    // نسخة من نص السؤال وقت الإجابة: لو السؤال اتغير بعدين، الإجابات القديمة تفضل مفهومة
    question: { type: String, required: true },
    text: { type: String, default: "", maxlength: 3000 },
  },
  { _id: false },
);

// مكان رسالة الطابور في Slack، عشان لو اتعدّل نعدّل نفس الرسالة بدل ما نكرر
const messageRefSchema = new mongoose.Schema(
  {
    channel: { type: String, required: true },
    ts: { type: String, required: true }, // ts = الـ ID بتاع الرسالة في Slack
  },
  { _id: false },
);

const standupSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    userId: { type: String, required: true },
    // "2026-11-16" بتوقيت التيم (مش Date): شوف Utils/day.js
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    answers: { type: [answerSchema], default: [] },
    message: { type: messageRefSchema, default: null },
  },
  { timestamps: true },
);

// طابور واحد بس لكل (تيم + شخص + يوم). لو كتبه تاني نفس اليوم، بيتعدّل مش بيتكرر
standupSchema.index({ team: 1, userId: 1, day: 1 }, { unique: true });

const StandupModel = mongoose.model("Standup", standupSchema);
export default StandupModel;
