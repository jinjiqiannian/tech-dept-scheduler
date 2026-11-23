import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "../config";
import { schema } from "./schema";

export type AppDatabase = Database.Database;

/**
 * 轻量迁移：本项目没有迁移框架，schema.ts 里的 CREATE TABLE IF NOT EXISTS 不会改动已有表。
 * 新增列必须在这里登记一条，启动时按需 ALTER TABLE，因此每条都必须幂等。
 */
const columnMigrations: { table: string; column: string; definition: string }[] = [
  // 2026-11-12 任务归档：记录归档时间，NULL 表示仍在看板上
  { table: "tasks", column: "archived_at", definition: "TEXT" }
];

/** 废弃列清理：曾经短暂用过的 status 列（active/cancelled）已被 archived_at 取代。 */
const columnDrops: { table: string; column: string }[] = [
  { table: "tasks", column: "status" }
];

function tableColumns(db: AppDatabase, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((item) => item.name);
}

function applyColumnMigrations(db: AppDatabase): void {
  for (const migration of columnMigrations) {
    if (tableColumns(db, migration.table).includes(migration.column)) continue;
    db.exec(`ALTER TABLE ${migration.table} ADD COLUMN ${migration.column} ${migration.definition}`);
  }
  for (const drop of columnDrops) {
    if (!tableColumns(db, drop.table).includes(drop.column)) continue;
    try {
      db.exec(`ALTER TABLE ${drop.table} DROP COLUMN ${drop.column}`);
    } catch {
      // 老版本 SQLite 不支持 DROP COLUMN，留着这一列不影响功能
    }
  }
}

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
  applyColumnMigrations(db);
  return db;
}
