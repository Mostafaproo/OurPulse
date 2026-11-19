// Puts a backup from backups/ back into the database. It backs up the current data first, so a restore can be undone too.
// Usage: npm run restore <backup>   (without a name it lists the backups). Stop the bot first.
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import connectDB, { disconnectDB } from "../src/config/db.js";
import { BACKUPS_DIR, backupDatabase, backupFolderName, restoreDatabase } from "../src/Utils/backup.js";

const listBackups = () =>
  fs.existsSync(BACKUPS_DIR)
    ? fs.readdirSync(BACKUPS_DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort().reverse()
    : [];

const [name] = process.argv.slice(2);
const dir = name && path.resolve(BACKUPS_DIR, name);
if (!dir || !fs.existsSync(dir)) {
  if (name) console.error(`No backup "${name}" in ${path.relative(process.cwd(), BACKUPS_DIR)}`);
  const backups = listBackups();
  console.log(backups.length > 0 ? `Backups (newest first):\n${backups.map((b) => `  ${b}`).join("\n")}` : "No backups yet: npm run backup");
  console.log("Usage: npm run restore <backup>   (stop the bot first)");
  process.exit(name ? 1 : 0);
}

await connectDB();
try {
  const db = mongoose.connection.db;
  const safetyDir = path.join(BACKUPS_DIR, `${backupFolderName()}_before-restore`);
  const saved = await backupDatabase(db, safetyDir);
  if (Object.keys(saved).length > 0) console.log(`Current data saved first to ${path.relative(process.cwd(), safetyDir)}`);

  const counts = await restoreDatabase(db, dir);
  for (const [collection, count] of Object.entries(counts)) console.log(`  ${collection.padEnd(10)} ${count}`);
  console.log(`✅ Restored ${path.basename(dir)} into the "${db.databaseName}" database`);
  if (Object.keys(saved).length > 0) console.log(`   To undo: npm run restore ${path.basename(safetyDir)}`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
