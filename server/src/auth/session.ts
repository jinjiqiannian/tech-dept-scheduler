import { createHash, randomBytes } from "node:crypto";
import type { AppDatabase } from "../db/connection";
import { config } from "../config";

export const SESSION_COOKIE = "tech_session";

export type SessionUser = {
  id: number;
  name: string;
  username: string;
  role: "leader" | "member";
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createSession(db: AppDatabase, userId: number): { token: string; expiresAt: Date } {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.sessionDays * 24 * 60 * 60 * 1000);
  const user = db.prepare("SELECT session_version FROM users WHERE id = ?").get(userId) as { session_version: number };
  db.prepare("INSERT INTO sessions (user_id, token_hash, session_version, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(userId, hashToken(token), user.session_version, expiresAt.toISOString(), now.toISOString(), now.toISOString());
  return { token, expiresAt };
}

export function getSessionUser(db: AppDatabase, token?: string): SessionUser | null {
  if (!token) return null;
  const user = db.prepare(`
    SELECT u.id, u.name, u.username, u.role
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1 AND s.session_version = u.session_version
  `).get(hashToken(token), new Date().toISOString()) as SessionUser | undefined;
  return user || null;
}

export function destroySession(db: AppDatabase, token?: string): void {
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}
