import mongoose from "mongoose";

// Where a message is in Slack (ts is its ID), so we can update it later
export const messageRefSchema = new mongoose.Schema(
  {
    channel: { type: String, required: true },
    ts: { type: String, required: true },
  },
  { _id: false },
);
