import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../app";
import { createDatabase, type AppDatabase } from "../db/connection";
import { hashPassword } from "../auth/password";

let db: AppDatabase;
let app: Express;
let leader: ReturnType<typeof request.agent>;
let memberOneId: number;
let memberTwoId: number;

function addUser(username: string, role: "leader" | "member" = "member") {
  const now = new Date().toISOString();
  const result = db.prepare("INSERT INTO users (name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(username, username, hashPassword("password123"), role, now, now);
  return Number(result.lastInsertRowid);
}

function taskInput(memberIds: number[]) {
  return {
    title: "迎新晚会设备保障",
    description: "检查音响、话筒和备用线材",
    startAt: "2026-11-07T08:00:00.000Z",
    endAt: "2026-11-07T12:00:00.000Z",
    location: "大学生活动中心",
    claimDeadline: "2026-11-06T10:00:00.000Z",
    requiredCount: memberIds.length,
    memberIds
  };
}

beforeEach(async () => {
  db = createDatabase(":memory:");
  app = createApp(db);
  addUser("leader01", "leader");
  memberOneId = addUser("member01");
  memberTwoId = addUser("member02");
  leader = request.agent(app);
  await leader.post("/api/auth/login").send({ username: "leader01", password: "password123" });
});

afterEach(() => db.close());

describe("任务创建与查询", () => {
  it("部长创建多人任务，看板汇总正确，部员可查看搭档", async () => {
    const created = await leader.post("/api/tasks").send(taskInput([memberOneId, memberTwoId])).expect(201);
    expect(created.body.task.assignments).toHaveLength(2);
    const board = await leader.get("/api/tasks").expect(200);
    expect(board.body.summary).toMatchObject({ taskCount: 1, requiredPeople: 2, pendingCount: 2, adjustmentCount: 0 });

    const member = request.agent(app);
    await member.post("/api/auth/login").send({ username: "member01", password: "password123" });
    const list = await member.get("/api/tasks").expect(200);
    expect(list.body.tasks).toHaveLength(1);
    const detail = await member.get(`/api/tasks/${created.body.task.id}`).expect(200);
    expect(detail.body.task.location).toBe("大学生活动中心");
    expect(detail.body.task.assignments.map((item: { memberName: string }) => item.memberName)).toEqual(["member01", "member02"]);
    expect(detail.body.task.myAssignment.status).toBe("pending");
  });

  it("拒绝人数不符，并阻止部员创建任务或查看他人任务", async () => {
    await leader.post("/api/tasks").send({ ...taskInput([memberOneId]), memberIds: [memberOneId, memberTwoId] }).expect(400);
    const created = await leader.post("/api/tasks").send(taskInput([memberOneId])).expect(201);
    const member = request.agent(app);
    await member.post("/api/auth/login").send({ username: "member02", password: "password123" });
    await member.post("/api/tasks").send(taskInput([memberTwoId])).expect(403);
    await member.get(`/api/tasks/${created.body.task.id}`).expect(404);
  });

  it("可复制任务并保留人员，复制后的安排重新待领取", async () => {
    const created = await leader.post("/api/tasks").send(taskInput([memberOneId, memberTwoId])).expect(201);
    const copied = await leader.post(`/api/tasks/${created.body.task.id}/copy`).send({
      startAt: "2026-11-14T08:00:00.000Z",
      endAt: "2026-11-14T12:00:00.000Z",
      claimDeadline: "2026-11-13T10:00:00.000Z"
    }).expect(201);
    expect(copied.body.task.id).not.toBe(created.body.task.id);
    expect(copied.body.task.startAt).toBe("2026-11-14T08:00:00.000Z");
    expect(copied.body.task.assignments.every((item: { status: string }) => item.status === "pending")).toBe(true);
  });
});
