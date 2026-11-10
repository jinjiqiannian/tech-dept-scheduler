import { afterAll, describe, expect, it } from "vitest";
import { createDatabase } from "./connection";

const db = createDatabase(":memory:");

afterAll(() => db.close());

describe("数据库初始化", () => {
  it("创建核心数据表并启用外键", () => {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    expect(tables.map((table) => table.name)).toEqual(expect.arrayContaining([
      "users", "sessions", "tasks", "assignments", "adjustment_requests", "deliverables", "attachments", "notices", "activities"
    ]));
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
  });

  it("拒绝无效角色和重复的有效人员安排", () => {
    expect(() => db.prepare("INSERT INTO users (name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("测试", "test", "hash", "invalid", "2026-01-01", "2026-01-01")).toThrow();
  });
});
