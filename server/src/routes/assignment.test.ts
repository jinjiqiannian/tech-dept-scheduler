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
let ids: { leader: number; one: number; two: number; three: number };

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

async function createTask(memberIds = [ids.one, ids.two]) {
  const response = await leader.post("/api/tasks").send({
    title: "周末设备保障", description: "调试音响并值守", startAt: "2026-11-07T08:00:00.000Z",
    endAt: "2026-11-07T12:00:00.000Z", location: "活动中心", claimDeadline: "2026-11-06T10:00:00.000Z",
    requiredCount: memberIds.length, memberIds
  }).expect(201);
  return response.body.task;
}

beforeEach(async () => {
  db = createDatabase(":memory:");
  app = createApp(db);
  ids = { leader: addUser("leader01", "leader"), one: addUser("member01"), two: addUser("member02"), three: addUser("member03") };
  leader = await login("leader01");
  memberOne = await login("member01");
  memberTwo = await login("member02");
});

afterEach(() => db.close());

describe("领取、进度与调整", () => {
  it("并发领取只有一个版本转换成功，全部人员完成后任务才完成", async () => {
    const task = await createTask();
    const mine = task.myAssignment || task.assignments.find((item: { memberId: number }) => item.memberId === ids.one);
    const responses = await Promise.all([
      memberOne.post(`/api/assignments/${mine.id}/accept`).send({ version: 1 }),
      memberOne.post(`/api/assignments/${mine.id}/accept`).send({ version: 1 })
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);

    const second = task.assignments.find((item: { memberId: number }) => item.memberId === ids.two);
    await memberTwo.post(`/api/assignments/${second.id}/accept`).send({ version: 1 }).expect(200);
    await memberOne.patch(`/api/assignments/${mine.id}/progress`).send({ status: "in_progress", version: 2 }).expect(200);
    await memberOne.patch(`/api/assignments/${mine.id}/progress`).send({ status: "completed", version: 3 }).expect(200);
    let detail = await leader.get(`/api/tasks/${task.id}`).expect(200);
    expect(detail.body.task.isCompleted).toBe(false);
    await memberTwo.patch(`/api/assignments/${second.id}/progress`).send({ status: "in_progress", version: 2 }).expect(200);
    await memberTwo.patch(`/api/assignments/${second.id}/progress`).send({ status: "completed", version: 3 }).expect(200);
    detail = await leader.get(`/api/tasks/${task.id}`).expect(200);
    expect(detail.body.task.isCompleted).toBe(true);
  });

  it("调整申请可驳回并恢复待领取", async () => {
    const task = await createTask([ids.one]);
    const assignment = task.assignments[0];
    await memberOne.post(`/api/assignments/${assignment.id}/adjustment-requests`).send({ version: 1, reason: "与课程冲突" }).expect(201);
    await memberOne.post(`/api/assignments/${assignment.id}/adjustment-requests`).send({ version: 2, reason: "重复申请" }).expect(409);
    const pending = await leader.get("/api/adjustment-requests?status=pending").expect(200);
    expect(pending.body.requests).toHaveLength(1);
    await leader.post(`/api/adjustment-requests/${pending.body.requests[0].id}/reject`).send({ resolutionNote: "请按原安排参加" }).expect(200);
    const detail = await memberOne.get(`/api/tasks/${task.id}`).expect(200);
    expect(detail.body.task.myAssignment.status).toBe("pending");
  });

  it("换人后原部员失去任务，新部员可领取", async () => {
    const task = await createTask([ids.one]);
    const assignment = task.assignments[0];
    await memberOne.post(`/api/assignments/${assignment.id}/adjustment-requests`).send({ version: 1, reason: "周末有事" }).expect(201);
    const pending = await leader.get("/api/adjustment-requests?status=pending");
    await leader.post(`/api/adjustment-requests/${pending.body.requests[0].id}/replace`).send({ newMemberId: ids.three, resolutionNote: "已协调" }).expect(200);
    await memberOne.get(`/api/tasks/${task.id}`).expect(404);
    const memberThree = await login("member03");
    const detail = await memberThree.get(`/api/tasks/${task.id}`).expect(200);
    expect(detail.body.task.myAssignment.status).toBe("pending");
    await memberThree.post(`/api/assignments/${detail.body.task.myAssignment.id}/accept`).send({ version: 1 }).expect(200);
  });

  it("改期后所有有效参与人重新确认", async () => {
    const task = await createTask();
    const one = task.assignments.find((item: { memberId: number }) => item.memberId === ids.one);
    const two = task.assignments.find((item: { memberId: number }) => item.memberId === ids.two);
    await memberTwo.post(`/api/assignments/${two.id}/accept`).send({ version: 1 }).expect(200);
    await memberOne.post(`/api/assignments/${one.id}/adjustment-requests`).send({ version: 1, reason: "时间冲突" }).expect(201);
    const pending = await leader.get("/api/adjustment-requests?status=pending");
    await leader.post(`/api/adjustment-requests/${pending.body.requests[0].id}/reschedule`).send({
      startAt: "2026-11-08T08:00:00.000Z", endAt: "2026-11-08T12:00:00.000Z",
      claimDeadline: "2026-11-07T10:00:00.000Z", resolutionNote: "调整到周日"
    }).expect(200);
    const detail = await leader.get(`/api/tasks/${task.id}`).expect(200);
    expect(detail.body.task.assignments.every((item: { status: string }) => item.status === "pending")).toBe(true);
  });
});
