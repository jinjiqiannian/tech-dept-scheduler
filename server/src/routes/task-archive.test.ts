import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../app";
import { createDatabase, type AppDatabase } from "../db/connection";
import { hashPassword } from "../auth/password";
import { config } from "../config";

let db: AppDatabase;
let app: Express;
let leader: ReturnType<typeof request.agent>;
let member: ReturnType<typeof request.agent>;
let memberOneId: number;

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
  leader = request.agent(app);
  await leader.post("/api/auth/login").send({ username: "leader01", password: "password123" });
  member = request.agent(app);
  await member.post("/api/auth/login").send({ username: "member01", password: "password123" });
});

afterEach(() => db.close());

describe("任务归档与恢复", () => {
  it("归档后汇总归零、日历与统计排除、部员无法再领取，并自动关闭待处理申请", async () => {
    const created = await leader.post("/api/tasks").send(taskInput([memberOneId])).expect(201);
    const taskId = created.body.task.id;
    const assignmentId = created.body.task.assignments[0].id;

    await member.post(`/api/assignments/${assignmentId}/adjustment-requests`)
      .send({ version: created.body.task.assignments[0].version, reason: "周六有课" }).expect(201);

    const archived = await leader.post(`/api/tasks/${taskId}/archive`).expect(200);
    expect(archived.body.task.archivedAt).toBeTruthy();

    // 待处理申请随任务关闭，不会永久挂在部长待办里
    const requests = await leader.get(`/api/tasks/${taskId}/adjustments`).expect(200);
    expect(requests.body.requests).toHaveLength(1);
    expect(requests.body.requests[0].decision).toBe("rejected");

    // 看板仍保留该任务（供恢复），但汇总口径不含已归档任务
    const board = await leader.get("/api/tasks").expect(200);
    expect(board.body.tasks).toHaveLength(1);
    expect(board.body.summary).toMatchObject({ taskCount: 0, requiredPeople: 0, pendingCount: 0, adjustmentCount: 0 });

    const calendar = await leader.get("/api/calendar?month=2026-11").expect(200);
    expect(calendar.body.tasks).toHaveLength(0);

    const stats = await leader.get("/api/statistics/workload?period=week&date=2026-11-07").expect(200);
    const row = stats.body.workload.find((item: { memberName: string }) => item.memberName === "member01");
    expect(row).toMatchObject({ pending: 0, accepted: 0, inProgress: 0, completed: 0, claimOverdue: 0, completionOverdue: 0 });

    // 部员仍能看到这张单子，但不能再领取
    const detail = await member.get(`/api/tasks/${taskId}`).expect(200);
    expect(detail.body.task.archivedAt).toBeTruthy();
    const current = detail.body.task.assignments[0];
    expect(current.status).toBe("pending");
    expect(current.claimOverdue).toBe(false);
    await member.post(`/api/assignments/${assignmentId}/accept`).send({ version: current.version }).expect(409);
  });

  it("重复归档返回 409，恢复后可正常领取，已归档任务不能编辑", async () => {
    const created = await leader.post("/api/tasks").send(taskInput([memberOneId])).expect(201);
    const taskId = created.body.task.id;

    await leader.post(`/api/tasks/${taskId}/archive`).expect(200);
    await leader.post(`/api/tasks/${taskId}/archive`).expect(409);
    await leader.put(`/api/tasks/${taskId}`).send(taskInput([memberOneId])).expect(409);

    const restored = await leader.post(`/api/tasks/${taskId}/restore`).expect(200);
    expect(restored.body.task.archivedAt).toBeNull();
    const board = await leader.get("/api/tasks").expect(200);
    expect(board.body.summary).toMatchObject({ taskCount: 1, requiredPeople: 1, pendingCount: 1 });

    const detail = await member.get(`/api/tasks/${taskId}`).expect(200);
    await member.post(`/api/assignments/${detail.body.task.assignments[0].id}/accept`)
      .send({ version: detail.body.task.assignments[0].version }).expect(200);
  });

  it("部员不能归档任务，未归档的任务不能恢复", async () => {
    const created = await leader.post("/api/tasks").send(taskInput([memberOneId])).expect(201);
    await member.post(`/api/tasks/${created.body.task.id}/archive`).expect(403);
    await leader.post(`/api/tasks/${created.body.task.id}/restore`).expect(409);
    await leader.post("/api/tasks/9999/archive").expect(404);
  });

  it("归档已完成任务保留成果记录，恢复后仍是已完成", async () => {
    const created = await leader.post("/api/tasks").send(taskInput([memberOneId])).expect(201);
    const taskId = created.body.task.id;
    let detail = await member.get(`/api/tasks/${taskId}`).expect(200);
    let assignment = detail.body.task.assignments[0];
    await member.post(`/api/assignments/${assignment.id}/accept`).send({ version: assignment.version }).expect(200);
    detail = await member.get(`/api/tasks/${taskId}`).expect(200);
    assignment = detail.body.task.assignments[0];
    await member.patch(`/api/assignments/${assignment.id}/progress`).send({ version: assignment.version, status: "in_progress" }).expect(200);
    detail = await member.get(`/api/tasks/${taskId}`).expect(200);
    assignment = detail.body.task.assignments[0];
    await member.patch(`/api/assignments/${assignment.id}/progress`).send({ version: assignment.version, status: "completed" }).expect(200);

    await leader.post(`/api/tasks/${taskId}/archive`).expect(200);
    await leader.post(`/api/tasks/${taskId}/restore`).expect(200);
    const after = await leader.get(`/api/tasks/${taskId}`).expect(200);
    expect(after.body.task.assignments[0].status).toBe("completed");
    expect(after.body.task.isCompleted).toBe(true);
  });
});

describe("任务彻底删除", () => {
  it("任务、人员安排、成果、附件行和磁盘文件一起清掉", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "task-delete-"));
    const originalDataDir = config.dataDir;
    (config as { dataDir: string }).dataDir = tmpDir;
    fs.mkdirSync(path.join(tmpDir, "uploads"), { recursive: true });
    try {
      const created = await leader.post("/api/tasks").send(taskInput([memberOneId])).expect(201);
      const taskId = created.body.task.id;
      const assignmentId = created.body.task.assignments[0].id;

      // 造一条成果 + 附件（跳过上传流程，直接写库和磁盘）
      const now = new Date().toISOString();
      const storedName = "draft-report.txt";
      fs.writeFileSync(path.join(tmpDir, "uploads", storedName), "hello");
      const deliverable = db.prepare("INSERT INTO deliverables (assignment_id, content, created_at, updated_at) VALUES (?, ?, ?, ?)")
        .run(assignmentId, "已完成初稿", now, now);
      db.prepare("INSERT INTO attachments (deliverable_id, original_name, stored_name, mime_type, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(Number(deliverable.lastInsertRowid), "初稿.txt", storedName, "text/plain", 5, now);

      // 再造一条待处理调整申请：它没有级联删除，必须被显式清理
      await member.post(`/api/assignments/${assignmentId}/adjustment-requests`).send({ version: 1, reason: "临时有事" }).expect(201);

      await leader.delete(`/api/tasks/${taskId}`).expect(204);

      expect(db.prepare("SELECT id FROM tasks WHERE id = ?").get(taskId)).toBeUndefined();
      expect((db.prepare("SELECT count(*) AS c FROM assignments WHERE task_id = ?").get(taskId) as { c: number }).c).toBe(0);
      expect((db.prepare("SELECT count(*) AS c FROM deliverables").get() as { c: number }).c).toBe(0);
      expect((db.prepare("SELECT count(*) AS c FROM attachments").get() as { c: number }).c).toBe(0);
      expect((db.prepare("SELECT count(*) AS c FROM adjustment_requests").get() as { c: number }).c).toBe(0);
      expect(fs.existsSync(path.join(tmpDir, "uploads", storedName))).toBe(false);

      // 删除后部员也查不到这张单子
      await member.get(`/api/tasks/${taskId}`).expect(404);
    } finally {
      (config as { dataDir: string }).dataDir = originalDataDir;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("部员不能删除任务，删除不存在的任务返回 404", async () => {
    const created = await leader.post("/api/tasks").send(taskInput([memberOneId])).expect(201);
    await member.delete(`/api/tasks/${created.body.task.id}`).expect(403);
    await leader.delete("/api/tasks/9999").expect(404);
  });
});
