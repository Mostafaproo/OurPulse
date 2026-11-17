// الملخص: "ملخص طابور التيم ده، في اليوم ده، اتنشر هنا"
import mongoose from "mongoose";

const messageRefSchema = new mongoose.Schema(
  {
    channel: { type: String, required: true },
    ts: { type: String, required: true },
  },
  { _id: false },
);

const reportSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    // posting ← posted، أو failed (والسبب في error)
    status: { type: String, enum: ["posting", "posted", "failed"], default: "posting" },
    error: { type: String, default: null },
    // التفاصيل فين؟ thread = ردود تحت رسالة الملخص. byPerson و byQuestion = جوه رسالة الملخص.
    // none = مفيش تفاصيل (async: كل طابور اتنشر لوحده)
    details: { type: String, enum: ["thread", "byPerson", "byQuestion", "none"], default: "none" },
    message: { type: messageRefSchema, default: null }, // رسالة الملخص، عشان نحدّثها لو حد كتب متأخر
    postedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// ملخص واحد بس لكل تيم في اليوم (نفس فكرة التذكير: نحجز الأول وبعدين ننشر)
reportSchema.index({ team: 1, day: 1 }, { unique: true });

const ReportModel = mongoose.model("Report", reportSchema);
export default ReportModel;
