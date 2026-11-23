import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import type { AppDatabase } from "../db/connection";
import { parseAccountFile, type ImportError } from "../services/account-import.service";
import { hashPassword } from "../auth/password";
import { requireAuth, requireLeader } from "../middleware/auth";
import { httpError } from "../middleware/error";

const createSchema = z.object({
  name: z.string().trim().min(1, "请输入姓名").max(50, "姓名过长"),
  username: z.string().trim().regex(/^[A-Za-z0-9_.-]{3,32}$/, "账号需为 3–32 位字母、数字或 _ . -"),
  password: z.string().min(8, "初始密码至少 8 位").max(128, "密码不能超过 128 位"),
  role: z.enum(["leader", "member"]).default("member")
});

const importUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

const resetPasswordSchema = z.object({
  password: z.string().min(8, "新密码至少 8 位").max(128, "密码不能超过 128 位")
});

export function memberRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db), requireLeader);

  router.get("/", (req, res) => {
    const includeLeaders = z.enum(["1", "true"]).optional().parse(req.query.includeLeaders);
    const members = db.prepare(`SELECT id, name, username, role, is_active, created_at FROM users
      ${includeLeaders ? "" : "WHERE role = 'member'"} ORDER BY is_active DESC, role, name`).all();
    res.json({ members });
  });

  router.post("/", (req, res) => {
    const input = createSchema.parse(req.body);
    const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(input.username);
    if (existing) throw httpError(409, "USERNAME_EXISTS", "该账号已存在");
    const now = new Date().toISOString();
    const result = db.prepare("INSERT INTO users (name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(input.name, input.username, hashPassword(input.password), input.role, now, now);
    res.status(201).json({ member: { id: Number(result.lastInsertRowid), name: input.name, username: input.username, role: input.role, is_active: 1 } });
  });

  router.post("/import", importUpload.single("file"), async (req, res, next) => {
    try {
      if (!req.file) throw httpError(400, "NO_FILE", "请选择要导入的 Excel 或 CSV 文件");
      const { accounts, errors } = await parseAccountFile(req.file.originalname, req.file.buffer);
      if (errors.length) {
        res.status(400).json({ error: { code: "IMPORT_VALIDATION_ERROR", message: "文件中有错误，已取消整批导入", details: errors } });
        return;
      }

      const placeholders = accounts.map(() => "?").join(",");
      const existing = db.prepare(`SELECT username FROM users WHERE username IN (${placeholders})`).all(...accounts.map((account) => account.username)) as { username: string }[];
      const duplicateErrors: ImportError[] = [];
      const existingNames = new Set(existing.map((item) => item.username.toLowerCase()));
      for (const account of accounts) {
        if (existingNames.has(account.username.toLowerCase())) duplicateErrors.push({ row: account.row, message: "账号已存在于系统中" });
      }
      if (duplicateErrors.length) {
        res.status(400).json({ error: { code: "IMPORT_VALIDATION_ERROR", message: "文件中已有重复账号，已取消整批导入", details: duplicateErrors.slice(0, 20) } });
        return;
      }

      const hashedAccounts = accounts.map((account) => ({ ...account, passwordHash: hashPassword(account.password) }));
      db.transaction(() => {
        const now = new Date().toISOString();
        const statement = db.prepare("INSERT INTO users (name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)");
        for (const account of hashedAccounts) statement.run(account.name, account.username, account.passwordHash, account.role, now, now);
      })();
      res.status(201).json({ createdCount: accounts.length });
    } catch (error) {
      next(error);
    }
  });

  // 部长重置他人密码：不校验原密码（这正是忘记密码的场景），因此禁止对自己使用，
  // 自己的密码必须走 /api/auth/change-password 校验原密码。
  router.post("/:id/reset-password", (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const { password } = resetPasswordSchema.parse(req.body);
    const account = db.prepare("SELECT id, name FROM users WHERE id = ?").get(id) as { id: number; name: string } | undefined;
    if (!account) throw httpError(404, "NOT_FOUND", "账号不存在");
    if (id === req.user!.id) throw httpError(409, "RESET_SELF", "请使用「修改密码」功能修改自己的密码");
    const now = new Date().toISOString();
    db.transaction(() => {
      db.prepare("UPDATE users SET password_hash = ?, session_version = session_version + 1, updated_at = ? WHERE id = ?")
        .run(hashPassword(password), now, id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
    })();
    res.json({ message: `已重置 ${account.name} 的密码，该账号原有的登录状态已失效` });
  });

  router.patch("/:id/status", (req, res) => {    const id = z.coerce.number().int().positive().parse(req.params.id);
    const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
    const account = db.prepare("SELECT id, role, is_active FROM users WHERE id = ?").get(id) as { id: number; role: "leader" | "member"; is_active: number } | undefined;
    if (!account) throw httpError(404, "NOT_FOUND", "账号不存在");
    if (!isActive && id === req.user!.id) throw httpError(409, "CANNOT_DISABLE_SELF", "不能停用当前登录的自己的账号");
    if (!isActive && account.role === "leader" && account.is_active) {
      const { count } = db.prepare("SELECT count(*) AS count FROM users WHERE role = 'leader' AND is_active = 1").get() as { count: number };
      if (count <= 1) throw httpError(409, "LAST_LEADER", "不能停用最后一名启用中的部长");
    }
    const now = new Date().toISOString();
    db.transaction(() => {
      db.prepare("UPDATE users SET is_active = ?, session_version = session_version + 1, updated_at = ? WHERE id = ?")
        .run(isActive ? 1 : 0, now, id);
      if (!isActive) db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
    })();
    res.json({ message: isActive ? "账号已启用" : "账号已停用" });
  });

  return router;
}
