import mongoose from "mongoose";
import { messageRefSchema } from "./messageRef.schema.js";

const reportSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: { type: String, enum: ["posting", "posted", "failed"], default: "posting" },
    error: { type: String, default: null },
    // Where the standups went: replies in a thread, inside the report itself, or nowhere (async mode)
    details: { type: String, enum: ["thread", "byPerson", "byQuestion", "none"], default: "none" },
    message: { type: messageRefSchema, default: null }, // to update the report when someone writes late
    postedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

reportSchema.index({ team: 1, day: 1 }, { unique: true }); // one report per team per day

const ReportModel = mongoose.model("Report", reportSchema);
export default ReportModel;
