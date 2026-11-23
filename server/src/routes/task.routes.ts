import { Router } from "express";
import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { requireAuth, requireLeader } from "../middleware/auth";
import { archiveTask, copyTask, createTask, deleteTask, getTaskDetail, listTasks, restoreTask, taskInputSchema, updateTask } from "../services/task.service";
import { httpError } from "../middleware/error";

const idSchema = z.coerce.number().int().positive();
const rangeSchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional()
});
const copySchema = z.object({
  startAt: z.string().datetime({ offset: true }).optional(),
  endAt: z.string().datetime({ offset: true }).optional(),
  claimDeadline: z.string().datetime({ offset: true }).optional()
});

export function taskRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get("/", (req, res) => {
    const range = rangeSchema.parse(req.query);
    res.json(listTasks(db, req.user!, range.from, range.to));
  });

  router.post("/", requireLeader, (req, res) => {
    const input = taskInputSchema.parse(req.body);
    const taskId = createTask(db, input, req.user!.id);
    res.status(201).json(getTaskDetail(db, taskId, req.user!));
  });

  router.get("/:id", (req, res) => {
    res.json(getTaskDetail(db, idSchema.parse(req.params.id), req.user!));
  });

  router.put("/:id", requireLeader, (req, res) => {
    const taskId = idSchema.parse(req.params.id);
    const input = taskInputSchema.parse(req.body);
    updateTask(db, taskId, input);
    res.json(getTaskDetail(db, taskId, req.user!));
  });

  router.post("/:id/copy", requireLeader, (req, res) => {
    const taskId = copyTask(db, idSchema.parse(req.params.id), req.user!.id, copySchema.parse(req.body));
    res.status(201).json(getTaskDetail(db, taskId, req.user!));
  });

  router.post("/:id/archive", requireLeader, (req, res) => {
    const taskId = idSchema.parse(req.params.id);
    archiveTask(db, taskId, req.user!.id);
    res.json(getTaskDetail(db, taskId, req.user!));
  });

  router.post("/:id/restore", requireLeader, (req, res) => {
    const taskId = idSchema.parse(req.params.id);
    restoreTask(db, taskId);
    res.json(getTaskDetail(db, taskId, req.user!));
  });

  // 彻底删除：记录、人员安排、成果、附件文件全部清掉，不可恢复
  router.delete("/:id", requireLeader, (req, res) => {
    deleteTask(db, idSchema.parse(req.params.id));
    res.status(204).end();
  });

  router.get("/:id/adjustments", requireLeader, (req, res) => {
    const taskId = idSchema.parse(req.params.id);
    if (!db.prepare("SELECT id FROM tasks WHERE id = ?").get(taskId)) throw httpError(404, "NOT_FOUND", "任务不存在");
    const requests = db.prepare(`
      SELECT ar.id, ar.assignment_id AS assignmentId, ar.reason, ar.decision, ar.resolution_note AS resolutionNote,
        ar.handled_at AS handledAt, ar.created_at AS createdAt, u.name AS memberName
      FROM adjustment_requests ar JOIN assignments a ON a.id = ar.assignment_id JOIN users u ON u.id = a.member_id
      WHERE a.task_id = ? ORDER BY ar.created_at DESC
    `).all(taskId);
    res.json({ requests });
  });

  return router;
}
