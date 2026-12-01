import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "./env.js";

// Some networks' DNS can't look up mongodb+srv:// (Atlas) links, so we retry once with public DNS
const PUBLIC_DNS = ["8.8.8.8", "1.1.1.1"];

const connect = () => mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
const isSrvLookupError = (err) => ["querySrv", "queryTxt"].includes(err?.syscall);

const connectDB = async () => {
  try {
    await connect();
  } catch (err) {
    if (!isSrvLookupError(err)) throw err;
    console.warn(`⚠️ This PC's DNS couldn't find the MongoDB address (${err.code}), trying public DNS (${PUBLIC_DNS.join(", ")})`);
    dns.setServers(PUBLIC_DNS);
    await connect();
  }
  // Never log the URI: it may contain the password
  console.log(`🍃 MongoDB connected: ${whereIs(mongoose.connection.host)} (database: ${mongoose.connection.name})`);
};

export function whereIs(host = "") {
  if (["127.0.0.1", "localhost", "::1"].includes(host)) return "local";
  if (host.endsWith(".mongodb.net")) return "Atlas";
  return host || "unknown";
}

export const disconnectDB = () => mongoose.disconnect();

export default connectDB;
