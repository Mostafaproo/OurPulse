// Saves the whole database to backups/<date_time>/, one JSON file per collection. Needs no extra tools.
// Usage: npm run backup   (another database, like Atlas: set MONGODB_URI first, see README)
import path from "node:path";
import mongoose from "mongoose";
import connectDB, { disconnectDB } from "../src/config/db.js";
import { BACKUPS_DIR, backupDatabase, backupFolderName } from "../src/Utils/backup.js";

await connectDB();
try {
  const dir = path.join(BACKUPS_DIR, backupFolderName());
  const counts = await backupDatabase(mongoose.connection.db, dir);

  if (Object.keys(counts).length === 0) {
    console.log("The database is empty: nothing to back up");
  } else {
    for (const [name, count] of Object.entries(counts)) console.log(`  ${name.padEnd(10)} ${count}`);
    console.log(`✅ Saved to ${path.relative(process.cwd(), dir)}`);
    console.log(`   To put it back: npm run restore ${path.basename(dir)}`);
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
