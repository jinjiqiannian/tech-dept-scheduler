import { randomBytes } from "node:crypto";
import type { AppDatabase } from "./db/connection";
import { hashPassword } from "./auth/password";

export function bootstrapLeader(db: AppDatabase): { username: string; password: string } | null {
  return db.transaction(() => {
    const existing = db.prepare("SELECT id FROM users WHERE role = 'leader' LIMIT 1").get();
    if (existing) return null;

    const username = "admin";
    const password = randomBytes(12).toString("base64url");
    const now = new Date().toISOString();
    db.prepare("INSERT INTO users (name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, 'leader', ?, ?)")
      .run("部长", username, hashPassword(password), now, now);
    return { username, password };
  })();
}
