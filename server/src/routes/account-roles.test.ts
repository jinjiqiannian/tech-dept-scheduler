import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../app";
import { createDatabase, type AppDatabase } from "../db/connection";
import { bootstrapLeader } from "../bootstrap";

let db: AppDatabase;
let app: Express;
let leader: ReturnType<typeof request.agent>;
let adminId: number;

beforeEach(async () => {
  db = createDatabase(":memory:");
  app = createApp(db);
  const initial = bootstrapLeader(db)!;
  adminId = Number((db.prepare("SELECT id FROM users WHERE username = 'admin'").get() as { id: number }).id);
  leader = request.agent(app);
  await leader.post("/api/auth/login").send({ username: "admin", password: initial.password }).expect(200);
});

afterEach(() => db.close());

describe("多部长账号", () => {
  it("可创建同权部长，任务成员列表仍只返回部员", async () => {
    await leader.post("/api/members").send({ name: "另一位部长", username: "leader02", password: "password123", role: "leader" }).expect(201);
    await leader.post("/api/members").send({ name: "普通部员", username: "member01", password: "password123", role: "member" }).expect(201);
    const taskMembers = await leader.get("/api/members").expect(200);
    expect(taskMembers.body.members).toHaveLength(1);
    expect(taskMembers.body.members[0].role).toBe("member");
    const all = await leader.get("/api/members?includeLeaders=1").expect(200);
    expect(all.body.members).toHaveLength(3);

    const second = request.agent(app);
    await second.post("/api/auth/login").send({ username: "leader02", password: "password123" }).expect(200);
    await second.get("/api/members?includeLeaders=1").expect(200);
    await second.get("/api/statistics/workload?period=week&date=2026-11-05").expect(200);
  });

  it("不能停用自己，多部长时可停用其他部长且会话失效", async () => {
    const created = await leader.post("/api/members").send({ name: "另一位部长", username: "leader02", password: "password123", role: "leader" }).expect(201);
    await leader.patch(`/api/members/${adminId}/status`).send({ isActive: false }).expect(409);
    const second = request.agent(app);
    await second.post("/api/auth/login").send({ username: "leader02", password: "password123" }).expect(200);
    await leader.patch(`/api/members/${created.body.member.id}/status`).send({ isActive: false }).expect(200);
    await second.get("/api/auth/me").expect(401);
  });
});
