import { Router } from "express";
import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { requireAuth, requireLeader } from "../middleware/auth";
import { httpError } from "../middleware/error";

const activitySchema = z.object({
  title: z.string().trim().min(1, "请输入活动名称").max(120, "活动名称过长"),
  description: z.string().trim().max(3000, "活动说明过长").default(""),
  startAt: z.string().datetime({ offset: true }),
  endAt: z.string().datetime({ offset: true }),
  location: z.string().trim().max(200).default("")
}).refine((input) => input.startAt < input.endAt, { path: ["endAt"], message: "结束时间必须晚于开始时间" });
const idSchema = z.coerce.number().int().positive();

export function activityRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get("/", (_req, res) => {
    const activities = db.prepare("SELECT id, title, description, start_at AS startAt, end_at AS endAt, location FROM activities ORDER BY start_at").all();
    res.json({ activities });
  });

  router.post("/", requireLeader, (req, res) => {
    const input = activitySchema.parse(req.body);
    const now = new Date().toISOString();
    const result = db.prepare("INSERT INTO activities (title, description, start_at, end_at, location, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(input.title, input.description, input.startAt, input.endAt, input.location, req.user!.id, now, now);
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.put("/:id", requireLeader, (req, res) => {
    const id = idSchema.parse(req.params.id);
    const input = activitySchema.parse(req.body);
    const result = db.prepare("UPDATE activities SET title = ?, description = ?, start_at = ?, end_at = ?, location = ?, updated_at = ? WHERE id = ?")
      .run(input.title, input.description, input.startAt, input.endAt, input.location, new Date().toISOString(), id);
    if (!result.changes) throw httpError(404, "NOT_FOUND", "活动不存在");
    res.json({ message: "活动已更新" });
  });

  router.delete("/:id", requireLeader, (req, res) => {
    const result = db.prepare("DELETE FROM activities WHERE id = ?").run(idSchema.parse(req.params.id));
    if (!result.changes) throw httpError(404, "NOT_FOUND", "活动不存在");
    res.status(204).end();
  });

  return router;
}

export function calendarRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get("/", (req, res) => {
    const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "月份格式应为 YYYY-MM").parse(req.query.month);
    const [year, monthNumber] = month.split("-").map(Number);
    const from = new Date(year, monthNumber - 1, 1).toISOString();
    const to = new Date(year, monthNumber, 1).toISOString();
    const memberCondition = req.user!.role === "member" ? "AND EXISTS (SELECT 1 FROM assignments mine WHERE mine.task_id = t.id AND mine.member_id = ? AND mine.is_active = 1)" : "";
    const params = req.user!.role === "member" ? [from, to, req.user!.id] : [from, to];
    const tasks = db.prepare(`SELECT t.id, t.title, t.start_at AS startAt, t.end_at AS endAt, t.location
      FROM tasks t WHERE t.archived_at IS NULL AND t.end_at >= ? AND t.start_at < ? ${memberCondition} ORDER BY t.start_at`).all(...params);
    const activities = db.prepare("SELECT id, title, start_at AS startAt, end_at AS endAt, location FROM activities WHERE end_at >= ? AND start_at < ? ORDER BY start_at").all(from, to);
    res.json({ tasks, activities, range: { from, to } });
  });

  return router;
}
