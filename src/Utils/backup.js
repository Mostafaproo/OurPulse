// Backup and restore with the driver that ships with Mongoose, so no mongodump is needed.
// EJSON keeps the types (ObjectId, Date), so a restored document is exactly the original
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

const { EJSON } = mongoose.mongo.BSON;

export const BACKUPS_DIR = fileURLToPath(new URL("../../backups/", import.meta.url));

// e.g. 2026-11-19_14-30-05, so the folders sort by time
export function backupFolderName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

// One <collection>.json per collection. Returns { collection: count }
export async function backupDatabase(db, dir) {
  const collections = await db.listCollections({ type: "collection" }, { nameOnly: true }).toArray();
  const names = collections.map((c) => c.name).filter((name) => !name.startsWith("system.")).sort();
  const counts = {};
  if (names.length === 0) return counts;

  await fs.mkdir(dir, { recursive: true });
  for (const name of names) {
    const docs = await db.collection(name).find().toArray();
    await fs.writeFile(path.join(dir, `${name}.json`), EJSON.stringify(docs, null, 2, { relaxed: true }));
    counts[name] = docs.length;
  }
  return counts;
}

// Replaces each collection that has a file in dir. All files are read first,
// so a broken one stops the restore before anything is deleted
export async function restoreDatabase(db, dir) {
  const files = (await fs.readdir(dir)).filter((file) => file.endsWith(".json")).sort();
  if (files.length === 0) throw new Error(`No backup files in ${dir}`);

  const backup = [];
  for (const file of files) {
    let docs;
    try {
      docs = EJSON.parse(await fs.readFile(path.join(dir, file), "utf8"));
    } catch (err) {
      throw new Error(`${file} is not a valid backup file: ${err.message}`);
    }
    if (!Array.isArray(docs)) throw new Error(`${file} is not a valid backup file: expected a list of documents`);
    backup.push({ name: path.basename(file, ".json"), docs });
  }

  const counts = {};
  for (const { name, docs } of backup) {
    await db.collection(name).deleteMany({}); // not drop(): that would remove the indexes too
    if (docs.length > 0) await db.collection(name).insertMany(docs);
    counts[name] = docs.length;
  }
  return counts;
}
