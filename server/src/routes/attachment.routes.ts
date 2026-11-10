import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { config } from "../config";
import { requireAuth } from "../middleware/auth";
import { httpError } from "../middleware/error";

export function attachmentRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get("/:id/download", (req, res, next) => {
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const attachment = db.prepare(`
      SELECT at.original_name, at.stored_name, at.mime_type, a.member_id
      FROM attachments at JOIN deliverables d ON d.id = at.deliverable_id
      JOIN assignments a ON a.id = d.assignment_id
      WHERE at.id = ? AND a.is_active = 1
    `).get(id) as { original_name: string; stored_name: string; mime_type: string; member_id: number } | undefined;
    if (!attachment || (req.user!.role === "member" && attachment.member_id !== req.user!.id)) {
      throw httpError(404, "NOT_FOUND", "附件不存在");
    }
    const filePath = path.join(config.dataDir, "uploads", attachment.stored_name);
    if (!fs.existsSync(filePath)) throw httpError(404, "FILE_MISSING", "附件文件已丢失");
    res.setHeader("Content-Type", attachment.mime_type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.download(filePath, attachment.original_name, (error) => {
      if (error) next(error);
    });
  });

  return router;
}
