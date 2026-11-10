import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../app";
import { createDatabase, type AppDatabase } from "../db/connection";
import { hashPassword } from "../auth/password";
import { config } from "../config";

let db: AppDatabase;
let app: Express;
let tempDir: string;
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

beforeEach(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tech-scheduler-test-"));
  config.dataDir = tempDir;
  db = createDatabase(":memory:");
  app = createApp(db);
  addUser("leader01", "leader");
  memberIds = [addUser("member01"), addUser("member02")];
  leader = await login("leader01");
  memberOne = await login("member01");
  memberTwo = await login("member02");
});

afterEach(() => {
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("成果与附件", () => {
  it("领取前不能提交，重复保存只保留一份成果", async () => {
    const created = await leader.post("/api/tasks").send({
      title: "素材整理", description: "整理活动照片", startAt: "2026-11-07T08:00:00.000Z", endAt: "2026-11-07T12:00:00.000Z",
      location: "活动室", claimDeadline: "2026-11-06T10:00:00.000Z", requiredCount: 1, memberIds: [memberIds[0]]
    }).expect(201);
    const assignmentId = created.body.task.assignments[0].id;
    await memberOne.put(`/api/assignments/${assignmentId}/deliverable`).send({ content: "提前提交" }).expect(409);
    await memberOne.post(`/api/assignments/${assignmentId}/accept`).send({ version: 1 }).expect(200);
    await memberOne.put(`/api/assignments/${assignmentId}/deliverable`).send({ content: "第一版" }).expect(200);
    const saved = await memberOne.put(`/api/assignments/${assignmentId}/deliverable`).send({ content: "最终版" }).expect(200);
    expect(saved.body.deliverable.content).toBe("最终版");
    expect((db.prepare("SELECT count(*) AS count FROM deliverables WHERE assignment_id = ?").get(assignmentId) as { count: number }).count).toBe(1);
  });

  it("校验附件内容，且只有本人和部长能读取下载", async () => {
    const created = await leader.post("/api/tasks").send({
      title: "素材整理", description: "整理活动照片", startAt: "2026-11-07T08:00:00.000Z", endAt: "2026-11-07T12:00:00.000Z",
      location: "活动室", claimDeadline: "2026-11-06T10:00:00.000Z", requiredCount: 2, memberIds
    }).expect(201);
    const one = created.body.task.assignments.find((item: { memberId: number }) => item.memberId === memberIds[0]);
    const two = created.body.task.assignments.find((item: { memberId: number }) => item.memberId === memberIds[1]);
    await memberOne.post(`/api/assignments/${one.id}/accept`).send({ version: 1 });
    await memberTwo.post(`/api/assignments/${two.id}/accept`).send({ version: 1 });
    await memberOne.post(`/api/assignments/${one.id}/deliverable/attachments`)
      .attach("files", Buffer.from("not-a-png"), { filename: "fake.png", contentType: "image/png" }).expect(400);

    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("test-image-data")]);
    const uploaded = await memberOne.post(`/api/assignments/${one.id}/deliverable/attachments`)
      .attach("files", png, { filename: "proof.png", contentType: "image/png" }).expect(201);
    const attachmentId = uploaded.body.deliverable.attachments[0].id;
    await memberTwo.get(`/api/assignments/${one.id}/deliverable`).expect(404);
    await memberTwo.get(`/api/attachments/${attachmentId}/download`).expect(404);
    await leader.get(`/api/assignments/${one.id}/deliverable`).expect(200);
    await leader.get(`/api/attachments/${attachmentId}/download`).expect(200);
    expect(fs.readdirSync(path.join(tempDir, "uploads"))).toHaveLength(1);
  });
});
