import { Router } from "express";
import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { hashPassword, verifyPassword } from "../auth/password";
import { createSession, destroySession, SESSION_COOKIE } from "../auth/session";
import { requireAuth } from "../middleware/auth";
import { httpError } from "../middleware/error";
import { config } from "../config";

const loginSchema = z.object({ username: z.string().trim().min(1, "请输入账号"), password: z.string().min(1, "请输入密码") });
const passwordSchema = z.object({
  currentPassword: z.string().min(1, "请输入当前密码"),
  newPassword: z.string().min(8, "新密码至少 8 位").max(128, "新密码不能超过 128 位")
});

export function authRoutes(db: AppDatabase): Router {
  const router = Router();

  router.post("/login", (req, res) => {
    const input = loginSchema.parse(req.body);
    const user = db.prepare("SELECT * FROM users WHERE username = ? AND is_active = 1").get(input.username) as {
      id: number; name: string; username: string; role: "leader" | "member"; password_hash: string;
    } | undefined;
    if (!user || !verifyPassword(input.password, user.password_hash)) {
      throw httpError(401, "INVALID_CREDENTIALS", "账号或密码错误");
    }
    const session = createSession(db, user.id);
    res.cookie(SESSION_COOKIE, session.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: config.cookieSecure,
      expires: session.expiresAt,
      path: "/"
    });
    res.json({ user: { id: user.id, name: user.name, username: user.username, role: user.role } });
  });

  router.post("/logout", (req, res) => {
    destroySession(db, req.cookies?.[SESSION_COOKIE]);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
    res.status(204).end();
  });

  router.get("/me", requireAuth(db), (req, res) => {
    res.json({ user: req.user });
  });

  router.post("/change-password", requireAuth(db), (req, res) => {
    const input = passwordSchema.parse(req.body);
    const user = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user!.id) as { password_hash: string };
    if (!verifyPassword(input.currentPassword, user.password_hash)) {
      throw httpError(400, "INVALID_PASSWORD", "当前密码不正确");
    }
    const now = new Date().toISOString();
    db.transaction(() => {
      db.prepare("UPDATE users SET password_hash = ?, session_version = session_version + 1, updated_at = ? WHERE id = ?")
        .run(hashPassword(input.newPassword), now, req.user!.id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(req.user!.id);
    })();
    res.clearCookie(SESSION_COOKIE, { path: "/" });
    res.json({ message: "密码已修改，请重新登录" });
  });

  return router;
}
