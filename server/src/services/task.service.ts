import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import type { SessionUser } from "../auth/session";
import { httpError } from "../middleware/error";

const isoDate = z.string().datetime({ offset: true });

export const taskInputSchema = z.object({
  title: z.string().trim().min(1, "请输入任务名称").max(100, "任务名称过长"),
  description: z.string().trim().min(1, "请输入工作内容和要求").max(3000, "工作说明过长"),
  startAt: isoDate,
  endAt: isoDate,
  location: z.string().trim().min(1, "请输入地点").max(200, "地点过长"),
  claimDeadline: isoDate,
  requiredCount: z.number().int().min(1, "至少需要 1 人").max(50, "单项任务最多 50 人"),
  memberIds: z.array(z.number().int().positive()).max(50).refine((ids) => new Set(ids).size === ids.length, "不能重复选择部员")
}).superRefine((input, ctx) => {
  if (input.startAt >= input.endAt) ctx.addIssue({ code: "custom", path: ["endAt"], message: "结束时间必须晚于开始时间" });
  if (input.requiredCount !== input.memberIds.length) ctx.addIssue({ code: "custom", path: ["memberIds"], message: "所选部员人数必须与所需人数一致" });
});

export type TaskInput = z.infer<typeof taskInputSchema>;

const taskSelect = `
  SELECT t.id, t.title, t.description, t.start_at AS startAt, t.end_at AS endAt,
    t.location, t.claim_deadline AS claimDeadline, t.required_count AS requiredCount,
    t.created_by AS createdBy, u.name AS creatorName, t.created_at AS createdAt, t.updated_at AS updatedAt
  FROM tasks t JOIN users u ON u.id = t.created_by
`;

type TaskRow = {
  id: number; title: string; description: string; startAt: string; endAt: string;
  location: string; claimDeadline: string; requiredCount: number; createdBy: number;
  creatorName: string; createdAt: string; updatedAt: string;
};

type AssignmentRow = {
  id: number; taskId: number; memberId: number; memberName: string; status: string;
  version: number; acceptedAt: string | null; completedAt: string | null;
};

function assertActiveMembers(db: AppDatabase, memberIds: number[]): void {
  const placeholders = memberIds.map(() => "?").join(",");
  const rows = db.prepare(`SELECT id FROM users WHERE id IN (${placeholders}) AND role = 'member' AND is_active = 1`).all(...memberIds);
  if (rows.length !== memberIds.length) throw httpError(400, "INVALID_MEMBERS", "所选部员不存在或账号已停用");
}

function insertAssignment(db: AppDatabase, taskId: number, memberId: number, now: string): void {
  db.prepare("INSERT INTO assignments (task_id, member_id, status, created_at, updated_at) VALUES (?, ?, 'pending', ?, ?)")
    .run(taskId, memberId, now, now);
}

function assignmentsForTasks(db: AppDatabase, taskIds: number[]): Map<number, AssignmentRow[]> {
  const grouped = new Map<number, AssignmentRow[]>();
  if (!taskIds.length) return grouped;
  const placeholders = taskIds.map(() => "?").join(",");
  const rows = db.prepare(`
    SELECT a.id, a.task_id AS taskId, a.member_id AS memberId, u.name AS memberName,
      a.status, a.version, a.accepted_at AS acceptedAt, a.completed_at AS completedAt
    FROM assignments a JOIN users u ON u.id = a.member_id
    WHERE a.task_id IN (${placeholders}) AND a.is_active = 1 ORDER BY u.name
  `).all(...taskIds) as AssignmentRow[];
  for (const row of rows) grouped.set(row.taskId, [...(grouped.get(row.taskId) || []), row]);
  return grouped;
}

function presentTask(task: TaskRow, assignments: AssignmentRow[], user: SessionUser) {
  const now = new Date().toISOString();
  const myAssignment = user.role === "member" ? assignments.find((item) => item.memberId === user.id) || null : null;
  return {
    ...task,
    assignments: assignments.map((assignment) => ({
      ...assignment,
      claimOverdue: assignment.status === "pending" && task.claimDeadline < now,
      completionOverdue: assignment.status !== "completed" && task.endAt < now
    })),
    myAssignment,
    isCompleted: assignments.length > 0 && assignments.every((item) => item.status === "completed")
  };
}

export function createTask(db: AppDatabase, input: TaskInput, leaderId: number): number {
  assertActiveMembers(db, input.memberIds);
  return db.transaction(() => {
    const now = new Date().toISOString();
    const result = db.prepare(`
      INSERT INTO tasks (title, description, start_at, end_at, location, claim_deadline, required_count, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(input.title, input.description, input.startAt, input.endAt, input.location, input.claimDeadline, input.requiredCount, leaderId, now, now);
    const taskId = Number(result.lastInsertRowid);
    for (const memberId of input.memberIds) insertAssignment(db, taskId, memberId, now);
    return taskId;
  })();
}

export function updateTask(db: AppDatabase, taskId: number, input: TaskInput): void {
  assertActiveMembers(db, input.memberIds);
  db.transaction(() => {
    const current = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId) as {
      start_at: string; end_at: string; claim_deadline: string;
    } | undefined;
    if (!current) throw httpError(404, "NOT_FOUND", "任务不存在");
    const existing = db.prepare("SELECT id, member_id, status FROM assignments WHERE task_id = ? AND is_active = 1").all(taskId) as { id: number; member_id: number; status: string }[];
    const oldIds = existing.map((item) => item.member_id);
    const added = input.memberIds.filter((id) => !oldIds.includes(id));
    const removed = existing.filter((item) => !input.memberIds.includes(item.member_id));
    const timeChanged = current.start_at !== input.startAt || current.end_at !== input.endAt;
    const membershipChanged = added.length > 0 || removed.length > 0;

    if ((timeChanged || membershipChanged) && existing.some((item) => ["in_progress", "completed"].includes(item.status))) {
      throw httpError(409, "TASK_STARTED", "任务已开始，不能改期或更换人员");
    }
    const pendingRequest = db.prepare(`SELECT ar.id FROM adjustment_requests ar JOIN assignments a ON a.id = ar.assignment_id WHERE a.task_id = ? AND ar.decision = 'pending'`).get(taskId);
    if (pendingRequest) throw httpError(409, "ADJUSTMENT_PENDING", "请先处理该任务的调整申请");

    const now = new Date().toISOString();
    db.prepare(`UPDATE tasks SET title = ?, description = ?, start_at = ?, end_at = ?, location = ?, claim_deadline = ?, required_count = ?, updated_at = ? WHERE id = ?`)
      .run(input.title, input.description, input.startAt, input.endAt, input.location, input.claimDeadline, input.requiredCount, now, taskId);
    for (const item of removed) {
      db.prepare("UPDATE assignments SET is_active = 0, version = version + 1, updated_at = ? WHERE id = ?").run(now, item.id);
    }
    if (timeChanged) {
      db.prepare("UPDATE assignments SET status = 'pending', accepted_at = NULL, completed_at = NULL, version = version + 1, updated_at = ? WHERE task_id = ? AND is_active = 1")
        .run(now, taskId);
    }
    for (const memberId of added) insertAssignment(db, taskId, memberId, now);
  })();
}

export function listTasks(db: AppDatabase, user: SessionUser, from?: string, to?: string) {
  const conditions: string[] = [];
  const params: (string | number)[] = [];
  if (user.role === "member") {
    conditions.push("EXISTS (SELECT 1 FROM assignments mine WHERE mine.task_id = t.id AND mine.member_id = ? AND mine.is_active = 1)");
    params.push(user.id);
  }
  if (from) { conditions.push("t.end_at >= ?"); params.push(from); }
  if (to) { conditions.push("t.start_at <= ?"); params.push(to); }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const tasks = db.prepare(`${taskSelect} ${where} ORDER BY t.start_at ASC, t.id DESC`).all(...params) as TaskRow[];
  const grouped = assignmentsForTasks(db, tasks.map((task) => task.id));
  const presented = tasks.map((task) => presentTask(task, grouped.get(task.id) || [], user));
  const summary = user.role === "leader" ? {
    taskCount: tasks.length,
    requiredPeople: tasks.reduce((sum, task) => sum + task.requiredCount, 0),
    pendingCount: presented.reduce((sum, task) => sum + task.assignments.filter((item) => item.status === "pending").length, 0),
    adjustmentCount: presented.reduce((sum, task) => sum + task.assignments.filter((item) => item.status === "adjustment_requested").length, 0)
  } : null;
  return { tasks: presented, summary };
}

export function getTaskDetail(db: AppDatabase, taskId: number, user: SessionUser) {
  const task = db.prepare(`${taskSelect} WHERE t.id = ?`).get(taskId) as TaskRow | undefined;
  if (!task) throw httpError(404, "NOT_FOUND", "任务不存在");
  const assignments = assignmentsForTasks(db, [taskId]).get(taskId) || [];
  if (user.role === "member" && !assignments.some((item) => item.memberId === user.id)) {
    throw httpError(404, "NOT_FOUND", "任务不存在");
  }
  return { task: presentTask(task, assignments, user) };
}

export function copyTask(db: AppDatabase, taskId: number, leaderId: number, dates: { startAt?: string; endAt?: string; claimDeadline?: string }): number {
  const source = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId) as {
    title: string; description: string; start_at: string; end_at: string; location: string;
    claim_deadline: string; required_count: number;
  } | undefined;
  if (!source) throw httpError(404, "NOT_FOUND", "任务不存在");
  const memberIds = (db.prepare("SELECT member_id FROM assignments WHERE task_id = ? AND is_active = 1").all(taskId) as { member_id: number }[]).map((row) => row.member_id);
  const input = taskInputSchema.parse({
    title: source.title,
    description: source.description,
    startAt: dates.startAt || source.start_at,
    endAt: dates.endAt || source.end_at,
    location: source.location,
    claimDeadline: dates.claimDeadline || source.claim_deadline,
    requiredCount: source.required_count,
    memberIds
  });
  return createTask(db, input, leaderId);
}
