import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { httpError } from "../middleware/error";

export const rescheduleSchema = z.object({
  startAt: z.string().datetime({ offset: true }),
  endAt: z.string().datetime({ offset: true }),
  claimDeadline: z.string().datetime({ offset: true }),
  resolutionNote: z.string().trim().max(1000).optional().default("")
}).refine((input) => input.startAt < input.endAt, { path: ["endAt"], message: "结束时间必须晚于开始时间" });

function ownedAssignment(db: AppDatabase, assignmentId: number, memberId: number) {
  const assignment = db.prepare(`SELECT a.*, t.archived_at AS taskArchivedAt
    FROM assignments a JOIN tasks t ON t.id = a.task_id
    WHERE a.id = ? AND a.member_id = ? AND a.is_active = 1`).get(assignmentId, memberId) as {
    id: number; status: string; version: number; taskArchivedAt: string | null;
  } | undefined;
  if (!assignment) throw httpError(404, "NOT_FOUND", "人员安排不存在");
  if (assignment.taskArchivedAt) throw httpError(409, "TASK_ARCHIVED", "任务已归档，无需继续操作");
  return assignment;
}

function checkVersion(current: number, expected: number): void {
  if (current !== expected) throw httpError(409, "VERSION_CONFLICT", "安排已更新，请刷新后重试");
}

export function acceptAssignment(db: AppDatabase, assignmentId: number, memberId: number, version: number): void {
  db.transaction(() => {
    const assignment = ownedAssignment(db, assignmentId, memberId);
    checkVersion(assignment.version, version);
    if (assignment.status !== "pending") throw httpError(409, "INVALID_STATE", "当前状态不能确认领取");
    const now = new Date().toISOString();
    const result = db.prepare("UPDATE assignments SET status = 'accepted', accepted_at = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?")
      .run(now, now, assignmentId, version);
    if (!result.changes) throw httpError(409, "VERSION_CONFLICT", "安排已更新，请刷新后重试");
  })();
}

export function updateProgress(db: AppDatabase, assignmentId: number, memberId: number, status: "in_progress" | "completed", version: number): void {
  db.transaction(() => {
    const assignment = ownedAssignment(db, assignmentId, memberId);
    checkVersion(assignment.version, version);
    const allowed = (status === "in_progress" && assignment.status === "accepted") || (status === "completed" && assignment.status === "in_progress");
    if (!allowed) throw httpError(409, "INVALID_STATE", "请按待开始、进行中、已完成的顺序更新");
    const now = new Date().toISOString();
    const params = status === "completed" ? [status, now, now, assignmentId, version] : [status, now, assignmentId, version];
    const update = db.prepare(`UPDATE assignments SET status = ?, completed_at = ${status === "completed" ? "?" : "completed_at"}, version = version + 1, updated_at = ? WHERE id = ? AND version = ?`);
    const outcome = update.run(...params);
    if (!outcome.changes) throw httpError(409, "VERSION_CONFLICT", "安排已更新，请刷新后重试");
  })();
}

export function requestAdjustment(db: AppDatabase, assignmentId: number, memberId: number, reason: string, version: number): void {
  db.transaction(() => {
    const assignment = ownedAssignment(db, assignmentId, memberId);
    checkVersion(assignment.version, version);
    if (assignment.status !== "pending") throw httpError(409, "INVALID_STATE", "只有待领取任务可以申请调整");
    const existing = db.prepare("SELECT id FROM adjustment_requests WHERE assignment_id = ? AND decision = 'pending'").get(assignmentId);
    if (existing) throw httpError(409, "ADJUSTMENT_EXISTS", "已有待处理的调整申请");
    const now = new Date().toISOString();
    db.prepare("INSERT INTO adjustment_requests (assignment_id, reason, created_at) VALUES (?, ?, ?)").run(assignmentId, reason, now);
    db.prepare("UPDATE assignments SET status = 'adjustment_requested', version = version + 1, updated_at = ? WHERE id = ?").run(now, assignmentId);
  })();
}

function pendingRequest(db: AppDatabase, requestId: number) {
  const request = db.prepare(`
    SELECT ar.id, ar.assignment_id AS assignmentId, a.task_id AS taskId
    FROM adjustment_requests ar JOIN assignments a ON a.id = ar.assignment_id
    WHERE ar.id = ? AND ar.decision = 'pending' AND a.is_active = 1
  `).get(requestId) as { id: number; assignmentId: number; taskId: number } | undefined;
  if (!request) throw httpError(404, "NOT_FOUND", "待处理申请不存在");
  return request;
}

export function rejectAdjustment(db: AppDatabase, requestId: number, leaderId: number, note: string): void {
  db.transaction(() => {
    const request = pendingRequest(db, requestId);
    const now = new Date().toISOString();
    const result = db.prepare("UPDATE adjustment_requests SET decision = 'rejected', resolution_note = ?, handled_by = ?, handled_at = ? WHERE id = ? AND decision = 'pending'")
      .run(note, leaderId, now, requestId);
    if (!result.changes) throw httpError(409, "REQUEST_HANDLED", "该申请已处理");
    db.prepare("UPDATE assignments SET status = 'pending', version = version + 1, updated_at = ? WHERE id = ?").run(now, request.assignmentId);
  })();
}

export function rescheduleAdjustment(db: AppDatabase, requestId: number, leaderId: number, input: z.infer<typeof rescheduleSchema>): void {
  db.transaction(() => {
    const request = pendingRequest(db, requestId);
    const started = db.prepare("SELECT id FROM assignments WHERE task_id = ? AND is_active = 1 AND status IN ('in_progress', 'completed') LIMIT 1").get(request.taskId);
    if (started) throw httpError(409, "TASK_STARTED", "任务已开始，不能改期");
    const now = new Date().toISOString();
    db.prepare("UPDATE tasks SET start_at = ?, end_at = ?, claim_deadline = ?, updated_at = ? WHERE id = ?")
      .run(input.startAt, input.endAt, input.claimDeadline, now, request.taskId);
    db.prepare("UPDATE assignments SET status = 'pending', accepted_at = NULL, completed_at = NULL, version = version + 1, updated_at = ? WHERE task_id = ? AND is_active = 1")
      .run(now, request.taskId);
    const result = db.prepare("UPDATE adjustment_requests SET decision = 'rescheduled', resolution_note = ?, handled_by = ?, handled_at = ? WHERE id = ? AND decision = 'pending'")
      .run(input.resolutionNote, leaderId, now, requestId);
    if (!result.changes) throw httpError(409, "REQUEST_HANDLED", "该申请已处理");
  })();
}

export function replaceAdjustment(db: AppDatabase, requestId: number, leaderId: number, newMemberId: number, note: string): void {
  db.transaction(() => {
    const request = pendingRequest(db, requestId);
    const member = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'member' AND is_active = 1").get(newMemberId);
    if (!member) throw httpError(400, "INVALID_MEMBER", "替东部员不存在或已停用");
    const old = db.prepare("SELECT member_id FROM assignments WHERE id = ?").get(request.assignmentId) as { member_id: number };
    if (old.member_id === newMemberId) throw httpError(400, "INVALID_MEMBER", "请选择其他部员");
    const duplicate = db.prepare("SELECT id FROM assignments WHERE task_id = ? AND member_id = ? AND is_active = 1").get(request.taskId, newMemberId);
    if (duplicate) throw httpError(409, "MEMBER_EXISTS", "该部员已在此任务中");
    const now = new Date().toISOString();
    db.prepare("UPDATE assignments SET is_active = 0, version = version + 1, updated_at = ? WHERE id = ?").run(now, request.assignmentId);
    db.prepare("INSERT INTO assignments (task_id, member_id, status, created_at, updated_at) VALUES (?, ?, 'pending', ?, ?)")
      .run(request.taskId, newMemberId, now, now);
    const result = db.prepare("UPDATE adjustment_requests SET decision = 'replaced', resolution_note = ?, handled_by = ?, handled_at = ? WHERE id = ? AND decision = 'pending'")
      .run(note, leaderId, now, requestId);
    if (!result.changes) throw httpError(409, "REQUEST_HANDLED", "该申请已处理");
  })();
}
