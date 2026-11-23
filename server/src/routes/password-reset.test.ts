import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../app";
import { createDatabase, type AppDatabase } from "../db/connection";
import { hashPassword } from "../auth/password";

let db: AppDatabase;
let app: Express;
let leader: ReturnType<typeof request.agent>;
let leaderId: number;

function addUser(username: string, role: "leader" | "member" = "member", password = "password123") {
  const now = new Date().toISOString();
  const result = db.prepare("INSERT INTO users (name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(username, username, hashPassword(password), role, now, now);
  return Number(result.lastInsertRowid);
}

beforeEach(async () => {
  db = createDatabase(":memory:");
  app = createApp(db);
  leaderId = addUser("leader01", "leader");
  leader = request.agent(app);
  await leader.post("/api/auth/login").send({ username: "leader01", password: "password123" }).expect(200);
});

afterEach(() => db.close());

describe("部长重置账号密码", () => {
  it("重置后旧密码失效、旧会话被踢下线，新密码可登录", async () => {
    const created = await leader.post("/api/members").send({ name: "小明", username: "member09", password: "oldpass123", role: "member" }).expect(201);
    const memberId = created.body.member.id;

    const member = request.agent(app);
    await member.post("/api/auth/login").send({ username: "member09", password: "oldpass123" }).expect(200);
    await member.get("/api/auth/me").expect(200);

    const result = await leader.post(`/api/members/${memberId}/reset-password`).send({ password: "newpass456" }).expect(200);
    expect(result.body.message).toContain("小明");

    // 已登录会话立即失效
    await member.get("/api/auth/me").expect(401);
    await member.post("/api/auth/login").send({ username: "member09", password: "oldpass123" }).expect(401);
    await member.post("/api/auth/login").send({ username: "member09", password: "newpass456" }).expect(200);
    await member.get("/api/auth/me").expect(200);
  });

  it("重置其他部长的密码同样生效", async () => {
    const other = await leader.post("/api/members").send({ name: "副部长", username: "leader02", password: "oldpass123", role: "leader" }).expect(201);
    await leader.post(`/api/members/${other.body.member.id}/reset-password`).send({ password: "newpass456" }).expect(200);
    const second = request.agent(app);
    await second.post("/api/auth/login").send({ username: "leader02", password: "newpass456" }).expect(200);
    await second.get("/api/members?includeLeaders=1").expect(200);
  });

  it("不能重置自己的密码、密码过短、部员无权限、账号不存在", async () => {
    await leader.post(`/api/members/${leaderId}/reset-password`).send({ password: "newpass456" }).expect(409);
    const created = await leader.post("/api/members").send({ name: "小红", username: "member10", password: "oldpass123", role: "member" }).expect(201);
    await leader.post(`/api/members/${created.body.member.id}/reset-password`).send({ password: "1234567" }).expect(400);
    await leader.post("/api/members/9999/reset-password").send({ password: "newpass456" }).expect(404);

    const member = request.agent(app);
    await member.post("/api/auth/login").send({ username: "member10", password: "oldpass123" }).expect(200);
    await member.post(`/api/members/${created.body.member.id}/reset-password`).send({ password: "newpass456" }).expect(403);
  });
});
