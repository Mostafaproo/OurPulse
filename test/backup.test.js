// Backup and restore on a real MongoDB (a temporary database, dropped at the end) and a temporary folder.
// Needs MongoDB running on 127.0.0.1:27017
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { backupDatabase, backupFolderName, restoreDatabase } from "../src/Utils/backup.js";

const TEST_DB = "mongodb://127.0.0.1:27017/ourpulse_test_backup";
const { ObjectId } = mongoose.Types;
let db;
let tmp;

before(async () => {
  await mongoose.connect(TEST_DB, { serverSelectionTimeoutMS: 3000 });
  await mongoose.connection.dropDatabase();
  db = mongoose.connection.db;
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ourpulse-backup-"));
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await fs.rm(tmp, { recursive: true, force: true });
});

test("backupFolderName: local date and time, padded so the names sort by time", () => {
  assert.equal(backupFolderName(new Date(2026, 10, 9, 7, 5, 3)), "2026-11-09_07-05-03");
});

test("an empty database: nothing saved and no folder made", async () => {
  const dir = path.join(tmp, "empty");
  assert.deepEqual(await backupDatabase(db, dir), {});
  await assert.rejects(fs.access(dir));
});

const teamId = new ObjectId();
const team = {
  _id: teamId,
  key: "testing",
  members: ["U0ALICE", "U0BOB"],
  schedule: { days: [0, 1, 2, 3, 4], time: "10:00", followUpAfterMinutes: 60 },
  createdAt: new Date("2026-11-15T08:00:00.000Z"),
};
const standup = {
  _id: new ObjectId(),
  team: teamId,
  user: "U0ALICE",
  day: "2026-11-19",
  answers: [{ question: "What did you do yesterday?", answer: "Tests" }],
};

test("backup then restore brings back the same documents, with their types", async () => {
  await db.collection("teams").insertOne({ ...team });
  await db.collection("standups").insertOne({ ...standup });
  await db.createCollection("reports");
  const dir = path.join(tmp, "first");
  assert.deepEqual(await backupDatabase(db, dir), { reports: 0, standups: 1, teams: 1 });

  // Break the data: the team deleted, the standup changed, a report the backup didn't have
  await db.collection("teams").deleteMany({});
  await db.collection("standups").updateOne({}, { $set: { user: "U0BOB" } });
  await db.collection("reports").insertOne({ day: "2026-11-20" });

  assert.deepEqual(await restoreDatabase(db, dir), { reports: 0, standups: 1, teams: 1 });
  const [restoredTeam] = await db.collection("teams").find().toArray();
  const [restoredStandup] = await db.collection("standups").find().toArray();
  assert.deepEqual(restoredTeam, team);
  assert.deepEqual(restoredStandup, standup);
  assert.ok(restoredTeam._id instanceof ObjectId && restoredStandup.team instanceof ObjectId);
  assert.ok(restoredTeam.createdAt instanceof Date);
  assert.equal(await db.collection("reports").countDocuments(), 0);
});

test("restore keeps the indexes and leaves collections that aren't in the backup alone", async () => {
  await db.collection("reminders").createIndex({ team: 1, user: 1, day: 1 }, { unique: true, name: "one_per_day" });
  await db.collection("reminders").insertOne({ team: teamId, user: "U0ALICE", day: "2026-11-19" });
  const dir = path.join(tmp, "second");
  await backupDatabase(db, dir);

  await db.collection("audit").insertOne({ note: "made after the backup" });
  await restoreDatabase(db, dir);
  const indexes = await db.collection("reminders").indexes();
  assert.ok(indexes.some((index) => index.name === "one_per_day" && index.unique));
  assert.equal(await db.collection("audit").countDocuments(), 1);
});

test("a broken file stops the restore before anything is deleted", async () => {
  const dir = path.join(tmp, "broken");
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir, "standups.json"), "[]");
  await fs.writeFile(path.join(dir, "teams.json"), "{ not json");
  await assert.rejects(restoreDatabase(db, dir), /teams\.json is not a valid backup file/);
  assert.equal(await db.collection("standups").countDocuments(), 1);

  await fs.writeFile(path.join(dir, "teams.json"), '{"key": "testing"}');
  await assert.rejects(restoreDatabase(db, dir), /expected a list of documents/);
  assert.equal(await db.collection("standups").countDocuments(), 1);
});

test("a folder with no backup files is refused", async () => {
  const dir = path.join(tmp, "nothing");
  await fs.mkdir(dir);
  await assert.rejects(restoreDatabase(db, dir), /No backup files/);
});
