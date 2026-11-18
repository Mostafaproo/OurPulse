// MongoDB connection (like config/db.js in Sara7a)
import mongoose from "mongoose";
import { env } from "./env.js";

const connectDB = async () => {
  // If MongoDB isn't running, give up after 5 seconds instead of the default 30
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
  // We print only the database name, not the URI: the URI may contain a password (Atlas, for example)
  console.log(`🍃 MongoDB connected (database: ${mongoose.connection.name})`);
};

export const disconnectDB = () => mongoose.disconnect();

export default connectDB;
