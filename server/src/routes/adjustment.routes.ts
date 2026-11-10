import { Router } from "express";
import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { requireAuth, requireLeader } from "../middleware/auth";
import { rejectAdjustment, replaceAdjustment, rescheduleAdjustment, rescheduleSchema } from "../services/assignment.service";

const idSchema = z.coerce.number().int().positive();
const noteSchema = z.object({ resolutionNote: z.string().trim().max(1000).optional().default("") });

export function adjustmentRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db), requireLeader);

  router.get("/", (req, res) => {
    const status = z.enum(["pending", "all"]).optional().default("pending").parse(req.query.status);
    const requests = db.prepare(`
      SELECT ar.id, ar.assignment_id AS assignmentId, ar.reason, ar.decision, ar.resolution_note AS resolutionNote,
        ar.created_at AS createdAt, a.task_id AS taskId, t.title AS taskTitle, t.start_at AS startAt,
        t.end_at AS endAt, t.claim_deadline AS claimDeadline, t.location, u.name AS memberName
      FROM adjustment_requests ar
      JOIN assignments a ON a.id = ar.assignment_id
      JOIN tasks t ON t.id = a.task_id
      JOIN users u ON u.id = a.member_id
      ${status === "pending" ? "WHERE ar.decision = 'pending'" : ""}
      ORDER BY ar.created_at ASC
    `).all();
    res.json({ requests });
  });

  router.post("/:id/reject", (req, res) => {
    const input = noteSchema.parse(req.body);
    rejectAdjustment(db, idSchema.parse(req.params.id), req.user!.id, input.resolutionNote);
    res.json({ message: "已驳回申请，原安排恢复待领取" });
  });

  router.post("/:id/reschedule", (req, res) => {
    const input = rescheduleSchema.parse(req.body);
    rescheduleAdjustment(db, idSchema.parse(req.params.id), req.user!.id, input);
    res.json({ message: "任务已改期，相关人员需重新领取" });
  });

  router.post("/:id/replace", (req, res) => {
    const input = noteSchema.extend({ newMemberId: z.number().int().positive() }).parse(req.body);
    replaceAdjustment(db, idSchema.parse(req.params.id), req.user!.id, input.newMemberId, input.resolutionNote);
    res.json({ message: "已更换人员" });
  });

  return router;
}
