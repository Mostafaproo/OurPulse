// MongoDB connection (like config/db.js in Sara7a)
import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "./env.js";

const PUBLIC_DNS = ["8.8.8.8", "1.1.1.1"];

const connectDB = async () => {
  try {
    await connect();
  } catch (err) {
    if (!isSrvLookupError(err)) throw err;
    console.warn(`⚠️ This PC's DNS couldn't find the MongoDB address (${err.code}), trying public DNS (${PUBLIC_DNS.join(", ")})`);
    dns.setServers(PUBLIC_DNS);
    await connect();
  }
  // We print where it is and the database name, never the URI: the URI may contain a password (Atlas, for example)
  console.log(`🍃 MongoDB connected: ${whereIs(mongoose.connection.host)} (database: ${mongoose.connection.name})`);
};

/** "local" (this PC), "Atlas", or the server's name for any other MongoDB */
export function whereIs(host = "") {
  if (["127.0.0.1", "localhost", "::1"].includes(host)) return "local";
  if (host.endsWith(".mongodb.net")) return "Atlas";
  return host || "unknown";
}

// If MongoDB isn't running, give up after 5 seconds instead of the default 30
const connect = () => mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });

/** The lookup a mongodb+srv:// link needs first (SRV + TXT records) failed */
const isSrvLookupError = (err) => ["querySrv", "queryTxt"].includes(err?.syscall);

export const disconnectDB = () => mongoose.disconnect();

export default connectDB;
