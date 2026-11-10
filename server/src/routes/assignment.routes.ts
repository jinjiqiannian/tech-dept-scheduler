import { Router } from "express";
import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { requireAuth } from "../middleware/auth";
import { acceptAssignment, requestAdjustment, updateProgress } from "../services/assignment.service";

const idSchema = z.coerce.number().int().positive();
const versionSchema = z.object({ version: z.number().int().positive() });

export function assignmentRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.post("/:id/accept", (req, res) => {
    const { version } = versionSchema.parse(req.body);
    acceptAssignment(db, idSchema.parse(req.params.id), req.user!.id, version);
    res.json({ message: "已确认领取" });
  });

  router.patch("/:id/progress", (req, res) => {
    const input = versionSchema.extend({ status: z.enum(["in_progress", "completed"]) }).parse(req.body);
    updateProgress(db, idSchema.parse(req.params.id), req.user!.id, input.status, input.version);
    res.json({ message: "进度已更新" });
  });

  router.post("/:id/adjustment-requests", (req, res) => {
    const input = versionSchema.extend({ reason: z.string().trim().min(1, "请填写调整原因").max(1000, "调整原因过长") }).parse(req.body);
    requestAdjustment(db, idSchema.parse(req.params.id), req.user!.id, input.reason, input.version);
    res.status(201).json({ message: "调整申请已提交" });
  });

  return router;
}
