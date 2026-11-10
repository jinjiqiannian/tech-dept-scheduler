import { Router } from "express";
import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { requireAuth, requireLeader } from "../middleware/auth";
import { httpError } from "../middleware/error";

const noticeSchema = z.object({
  title: z.string().trim().min(1, "请输入通知标题").max(120, "通知标题过长"),
  body: z.string().trim().min(1, "请输入通知内容").max(5000, "通知内容过长")
});
const idSchema = z.coerce.number().int().positive();

export function noticeRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get("/", (_req, res) => {
    const notices = db.prepare(`SELECT n.id, n.title, n.body, n.created_at AS createdAt, n.updated_at AS updatedAt, u.name AS creatorName
      FROM notices n JOIN users u ON u.id = n.created_by ORDER BY n.created_at DESC`).all();
    res.json({ notices });
  });

  router.get("/:id", (req, res) => {
    const notice = db.prepare(`SELECT n.id, n.title, n.body, n.created_at AS createdAt, n.updated_at AS updatedAt, u.name AS creatorName
      FROM notices n JOIN users u ON u.id = n.created_by WHERE n.id = ?`).get(idSchema.parse(req.params.id));
    if (!notice) throw httpError(404, "NOT_FOUND", "通知不存在");
    res.json({ notice });
  });

  router.post("/", requireLeader, (req, res) => {
    const input = noticeSchema.parse(req.body);
    const now = new Date().toISOString();
    const result = db.prepare("INSERT INTO notices (title, body, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run(input.title, input.body, req.user!.id, now, now);
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.put("/:id", requireLeader, (req, res) => {
    const id = idSchema.parse(req.params.id);
    const input = noticeSchema.parse(req.body);
    const result = db.prepare("UPDATE notices SET title = ?, body = ?, updated_at = ? WHERE id = ?")
      .run(input.title, input.body, new Date().toISOString(), id);
    if (!result.changes) throw httpError(404, "NOT_FOUND", "通知不存在");
    res.json({ message: "通知已更新" });
  });

  router.delete("/:id", requireLeader, (req, res) => {
    const result = db.prepare("DELETE FROM notices WHERE id = ?").run(idSchema.parse(req.params.id));
    if (!result.changes) throw httpError(404, "NOT_FOUND", "通知不存在");
    res.status(204).end();
  });

  return router;
}
