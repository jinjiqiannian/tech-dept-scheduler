import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../app";
import { createDatabase, type AppDatabase } from "../db/connection";
import { hashPassword } from "../auth/password";

let db: AppDatabase;
let app: Express;
let leader: ReturnType<typeof request.agent>;
let memberOne: ReturnType<typeof request.agent>;
let memberTwo: ReturnType<typeof request.agent>;
let memberIds: number[];

function addUser(username: string, role: "leader" | "member" = "member") {
  const now = new Date().toISOString();
  const result = db.prepare("INSERT INTO users (name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(username, username, hashPassword("password123"), role, now, now);
  return Number(result.lastInsertRowid);
}

async function login(username: string) {
  const agent = request.agent(app);
  await agent.post("/api/auth/login").send({ username, password: "password123" });
  return agent;
}

async function createTask() {
  const response = await leader.post("/api/tasks").send({
    title: "周末设备保障", description: "调试设备", startAt: "2026-11-07T08:00:00.000Z", endAt: "2026-11-07T12:00:00.000Z",
    location: "活动中心", claimDeadline: "2026-11-06T10:00:00.000Z", requiredCount: 2, memberIds
  }).expect(201);
  return response.body.task;
}

beforeEach(async () => {
  db = createDatabase(":memory:");
  app = createApp(db);
  addUser("leader01", "leader");
  memberIds = [addUser("member01"), addUser("member02")];
  leader = await login("leader01");
  memberOne = await login("member01");
  memberTwo = await login("member02");
});

afterEach(() => db.close());

describe("通知、日历和统计", () => {
  it("通知仅部长可写，所有登录用户可读", async () => {
    const created = await leader.post("/api/notices").send({ title: "周末集合", body: "请提前十分钟到场" }).expect(201);
    const list = await memberOne.get("/api/notices").expect(200);
    expect(list.body.notices).toHaveLength(1);
    await memberOne.post("/api/notices").send({ title: "越权", body: "越权" }).expect(403);
    await leader.put(`/api/notices/${created.body.id}`).send({ title: "集合时间更新", body: "周六 15:50 集合" }).expect(200);
    await leader.delete(`/api/notices/${created.body.id}`).expect(204);
    const empty = await memberOne.get("/api/notices").expect(200);
    expect(empty.body.notices).toHaveLength(0);
  });

  it("日历按角色过滤任务，并向所有人返回跨天活动", async () => {
    await createTask();
    await leader.post("/api/activities").send({
      title: "迎新晚会", description: "全体参加", startAt: "2026-11-06T10:00:00.000Z",
      endAt: "2026-11-08T14:00:00.000Z", location: "活动中心"
    }).expect(201);
    const mine = await memberOne.get("/api/calendar?month=2026-11").expect(200);
    expect(mine.body.tasks).toHaveLength(1);
    expect(mine.body.activities).toHaveLength(1);
    const other = db.prepare("UPDATE assignments SET is_active = 0 WHERE member_id = ?").run(memberIds[1]);
    expect(other.changes).toBe(1);
    const filtered = await memberTwo.get("/api/calendar?month=2026-11").expect(200);
    expect(filtered.body.tasks).toHaveLength(0);
    expect(filtered.body.activities).toHaveLength(1);
  });

  it("工作量只统计周期内的有效安排，部员不能查看", async () => {
    const task = await createTask();
    const one = task.assignments.find((item: { memberId: number }) => item.memberId === memberIds[0]);
    await memberOne.post(`/api/assignments/${one.id}/accept`).send({ version: 1 }).expect(200);
    db.prepare("UPDATE assignments SET is_active = 0 WHERE member_id = ?").run(memberIds[1]);
    const stats = await leader.get("/api/statistics/workload?period=week&date=2026-11-04").expect(200);
    const first = stats.body.workload.find((item: { memberId: number }) => item.memberId === memberIds[0]);
    const second = stats.body.workload.find((item: { memberId: number }) => item.memberId === memberIds[1]);
    expect(first).toMatchObject({ pending: 0, accepted: 1, completed: 0 });
    expect(second).toMatchObject({ pending: 0, accepted: 0, completed: 0 });
    await memberOne.get("/api/statistics/workload?period=week&date=2026-11-04").expect(403);
  });
});
