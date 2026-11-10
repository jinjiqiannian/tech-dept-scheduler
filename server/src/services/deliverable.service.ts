import type { AppDatabase } from "../db/connection";
import type { SessionUser } from "../auth/session";
import { httpError } from "../middleware/error";

function accessibleAssignment(db: AppDatabase, assignmentId: number, user: SessionUser) {
  const assignment = db.prepare("SELECT id, member_id, status FROM assignments WHERE id = ? AND is_active = 1").get(assignmentId) as {
    id: number; member_id: number; status: string;
  } | undefined;
  if (!assignment || (user.role === "member" && assignment.member_id !== user.id)) {
    throw httpError(404, "NOT_FOUND", "人员安排不存在");
  }
  return assignment;
}

export function getDeliverable(db: AppDatabase, assignmentId: number, user: SessionUser) {
  accessibleAssignment(db, assignmentId, user);
  const row = db.prepare("SELECT id, assignment_id AS assignmentId, content, created_at AS createdAt, updated_at AS updatedAt FROM deliverables WHERE assignment_id = ?").get(assignmentId) as {
    id: number; assignmentId: number; content: string; createdAt: string; updatedAt: string;
  } | undefined;
  const attachments = row ? db.prepare("SELECT id, original_name AS originalName, mime_type AS mimeType, size_bytes AS sizeBytes, created_at AS createdAt FROM attachments WHERE deliverable_id = ? ORDER BY created_at").all(row.id) : [];
  return { deliverable: row ? { ...row, attachments } : { assignmentId, content: "", attachments: [] } };
}

export function ensureEditableDeliverable(db: AppDatabase, assignmentId: number, memberId: number): number {
  const assignment = accessibleAssignment(db, assignmentId, { id: memberId, role: "member", name: "", username: "" });
  if (!["accepted", "in_progress", "completed"].includes(assignment.status)) {
    throw httpError(409, "INVALID_STATE", "确认领取后才能提交成果");
  }
  const existing = db.prepare("SELECT id FROM deliverables WHERE assignment_id = ?").get(assignmentId) as { id: number } | undefined;
  if (existing) return existing.id;
  const now = new Date().toISOString();
  const result = db.prepare("INSERT INTO deliverables (assignment_id, content, created_at, updated_at) VALUES (?, '', ?, ?)").run(assignmentId, now, now);
  return Number(result.lastInsertRowid);
}

export function saveDeliverable(db: AppDatabase, assignmentId: number, memberId: number, content: string): void {
  ensureEditableDeliverable(db, assignmentId, memberId);
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO deliverables (assignment_id, content, created_at, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(assignment_id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`)
    .run(assignmentId, content, now, now);
}
