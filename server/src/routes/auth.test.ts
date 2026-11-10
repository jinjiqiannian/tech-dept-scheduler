import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../app";
import { createDatabase, type AppDatabase } from "../db/connection";
import { bootstrapLeader } from "../bootstrap";
import { hashPassword } from "../auth/password";

let db: AppDatabase;
let app: Express;

function addUser(username: string, role: "leader" | "member" = "member", password = "password123") {
  const now = new Date().toISOString();
  const result = db.prepare("INSERT INTO users (name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(username, username, hashPassword(password), role, now, now);
  return Number(result.lastInsertRowid);
}

beforeEach(() => {
  db = createDatabase(":memory:");
  app = createApp(db);
});

afterEach(() => db.close());

describe("登录与成员权限", () => {
  it("首次初始化只生成一次随机部长密码", () => {
    const first = bootstrapLeader(db);
    const second = bootstrapLeader(db);
    expect(first?.username).toBe("admin");
    expect(first?.password.length).toBeGreaterThanOrEqual(12);
    expect(second).toBeNull();
    const user = db.prepare("SELECT password_hash FROM users WHERE username = 'admin'").get() as { password_hash: string };
    expect(user.password_hash).not.toContain(first!.password);
  });

  it("登录后保持会话，错误密码不能登录", async () => {
    addUser("leader01", "leader");
    const agent = request.agent(app);
    await request(app).post("/api/auth/login").send({ username: "leader01", password: "wrong" }).expect(401);
    const login = await agent.post("/api/auth/login").send({ username: "leader01", password: "password123" }).expect(200);
    expect(login.headers["set-cookie"][0]).toContain("HttpOnly");
    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.user.role).toBe("leader");
  });

  it("修改密码后旧会话失效，新密码可重新登录", async () => {
    addUser("leader01", "leader");
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ username: "leader01", password: "password123" }).expect(200);
    await agent.post("/api/auth/change-password").send({ currentPassword: "password123", newPassword: "newpassword456" }).expect(200);
    await agent.get("/api/auth/me").expect(401);
    await request(app).post("/api/auth/login").send({ username: "leader01", password: "newpassword456" }).expect(200);
  });

  it("部员不能管理成员，停用账号立即使会话失效", async () => {
    addUser("leader01", "leader");
    const leader = request.agent(app);
    await leader.post("/api/auth/login").send({ username: "leader01", password: "password123" });
    const created = await leader.post("/api/members").send({ name: "林晓", username: "linxiao", password: "password123" }).expect(201);
    const member = request.agent(app);
    await member.post("/api/auth/login").send({ username: "linxiao", password: "password123" }).expect(200);
    await member.get("/api/members").expect(403);
    await leader.patch(`/api/members/${created.body.member.id}/status`).send({ isActive: false }).expect(200);
    await member.get("/api/auth/me").expect(401);
  });
});
