// الاتصال بـ MongoDB (زي config/db.js في Sara7a)
import mongoose from "mongoose";
import { env } from "./env.js";

const connectDB = async () => {
  // لو MongoDB مش شغالة، نقف بعد 5 ثواني بدل الـ 30 الافتراضية
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
  // بنطبع اسم الـ database بس، مش الـ URI: الـ URI ممكن يبقى فيه باسورد (Atlas مثلاً)
  console.log(`🍃 MongoDB connected (database: ${mongoose.connection.name})`);
};

export const disconnectDB = () => mongoose.disconnect();

export default connectDB;
