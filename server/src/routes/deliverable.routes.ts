import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import multer from "multer";
import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { config } from "../config";
import { requireAuth } from "../middleware/auth";
import { httpError } from "../middleware/error";
import { ensureEditableDeliverable, getDeliverable, saveDeliverable } from "../services/deliverable.service";
import { fileTypeAllowed, validateFileSignatures } from "../uploads/file-rules";

const idSchema = z.coerce.number().int().positive();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxFileSize, files: config.maxFiles },
  fileFilter: (_req, file, callback) => {
    if (!fileTypeAllowed(file.originalname, file.mimetype)) {
      callback(httpError(400, "INVALID_FILE_TYPE", `不支持文件 ${file.originalname} 的格式`));
      return;
    }
    callback(null, true);
  }
});

export function deliverableRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db));

  const prepareUpload: RequestHandler = (req, res, next) => {
    const assignmentId = idSchema.parse(req.params.id);
    res.locals.deliverableId = ensureEditableDeliverable(db, assignmentId, req.user!.id);
    next();
  };

  router.get("/:id/deliverable", (req, res) => {
    res.json(getDeliverable(db, idSchema.parse(req.params.id), req.user!));
  });

  router.put("/:id/deliverable", (req, res) => {
    const assignmentId = idSchema.parse(req.params.id);
    const { content } = z.object({ content: z.string().max(5000, "成果说明不能超过 5000 字") }).parse(req.body);
    saveDeliverable(db, assignmentId, req.user!.id, content);
    res.json(getDeliverable(db, assignmentId, req.user!));
  });

  router.post("/:id/deliverable/attachments", prepareUpload, upload.array("files", config.maxFiles), (req, res) => {
    const assignmentId = idSchema.parse(req.params.id);
    const deliverableId = res.locals.deliverableId as number;
    const files = (req.files || []) as Express.Multer.File[];
    if (!files.length) throw httpError(400, "NO_FILES", "请选择要上传的文件");
    validateFileSignatures(files);

    const uploadDir = path.join(config.dataDir, "uploads");
    fs.mkdirSync(uploadDir, { recursive: true });
    const saved: { storedName: string; file: Express.Multer.File }[] = [];
    try {
      for (const file of files) {
        const storedName = `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`;
        fs.writeFileSync(path.join(uploadDir, storedName), file.buffer, { flag: "wx" });
        saved.push({ storedName, file });
      }
      db.transaction(() => {
        const statement = db.prepare("INSERT INTO attachments (deliverable_id, original_name, stored_name, mime_type, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)");
        for (const item of saved) {
          statement.run(deliverableId, path.basename(item.file.originalname), item.storedName, item.file.mimetype, item.file.size, new Date().toISOString());
        }
      })();
    } catch (error) {
      for (const item of saved) fs.rmSync(path.join(uploadDir, item.storedName), { force: true });
      throw error;
    }
    res.status(201).json(getDeliverable(db, assignmentId, req.user!));
  });

  router.delete("/:id/deliverable/attachments/:attachmentId", prepareUpload, (req, res) => {
    const attachmentId = idSchema.parse(req.params.attachmentId);
    const deliverableId = res.locals.deliverableId as number;
    const attachment = db.prepare("SELECT id, stored_name FROM attachments WHERE id = ? AND deliverable_id = ?").get(attachmentId, deliverableId) as { id: number; stored_name: string } | undefined;
    if (!attachment) throw httpError(404, "NOT_FOUND", "附件不存在");
    db.prepare("DELETE FROM attachments WHERE id = ?").run(attachmentId);
    fs.rmSync(path.join(config.dataDir, "uploads", attachment.stored_name), { force: true });
    res.status(204).end();
  });

  return router;
}
