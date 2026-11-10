import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../app";
import { createDatabase, type AppDatabase } from "../db/connection";
import { bootstrapLeader } from "../bootstrap";

let db: AppDatabase;
let app: Express;
let leader: ReturnType<typeof request.agent>;

beforeEach(async () => {
  db = createDatabase(":memory:");
  app = createApp(db);
  const initial = bootstrapLeader(db)!;
  leader = request.agent(app);
  await leader.post("/api/auth/login").send({ username: "admin", password: initial.password }).expect(200);
});

afterEach(() => db.close());

describe("批量账号导入", () => {
  it("导入混合角色且不保存明文密码", async () => {
    const csv = "姓名,账号,初始密码,角色\n林晓,linxiao,password123,部员\n张敏,zhangmin,password456,部长";
    await leader.post("/api/members/import").attach("file", Buffer.from(csv), { filename: "accounts.csv", contentType: "text/csv" }).expect(201, { createdCount: 2 });
    const all = await leader.get("/api/members?includeLeaders=1").expect(200);
    expect(all.body.members).toHaveLength(3);
    const hashes = db.prepare("SELECT password_hash FROM users WHERE username IN ('linxiao', 'zhangmin')").all() as { password_hash: string }[];
    expect(hashes.every((item) => !item.password_hash.includes("password"))).toBe(true);
  });

  it("数据库重复账号导致整批回滚并返回行号", async () => {
    const csv = "姓名,账号,初始密码,角色\n林晓,linxiao,password123,部员\n重复部长,ADMIN,password456,部长";
    const response = await leader.post("/api/members/import").attach("file", Buffer.from(csv), { filename: "accounts.csv", contentType: "text/csv" }).expect(400);
    expect(response.body.error.details).toEqual([{ row: 3, message: "账号已存在于系统中" }]);
    expect((db.prepare("SELECT count(*) AS count FROM users").get() as { count: number }).count).toBe(1);
  });

  it("部员不能调用导入接口", async () => {
    await leader.post("/api/members").send({ name: "林晓", username: "linxiao", password: "password123", role: "member" }).expect(201);
    const member = request.agent(app);
    await member.post("/api/auth/login").send({ username: "linxiao", password: "password123" }).expect(200);
    const csv = "姓名,账号,初始密码,角色\n陈宇,chenyu,password123,部员";
    await member.post("/api/members/import").attach("file", Buffer.from(csv), { filename: "accounts.csv", contentType: "text/csv" }).expect(403);
  });
});
