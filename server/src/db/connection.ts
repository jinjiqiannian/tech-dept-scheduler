import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "../config";
import { schema } from "./schema";

export type AppDatabase = Database.Database;

export function createDatabase(filename?: string): AppDatabase {
  const databasePath = filename || path.join(config.dataDir, "app.sqlite");
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const db = new Database(databasePath);
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  if (databasePath !== ":memory:") db.pragma("journal_mode = WAL");
  db.exec(schema);
  return db;
}
