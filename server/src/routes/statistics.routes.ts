import { Router } from "express";
import { z } from "zod";
import type { AppDatabase } from "../db/connection";
import { requireAuth, requireLeader } from "../middleware/auth";

function periodRange(period: "week" | "month", date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const start = new Date(year, month - 1, day);
  start.setHours(0, 0, 0, 0);
  if (period === "week") start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  else start.setDate(1);
  const end = new Date(start);
  if (period === "week") end.setDate(end.getDate() + 7);
  else end.setMonth(end.getMonth() + 1);
  return { from: start.toISOString(), to: end.toISOString() };
}

export function statisticsRoutes(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db), requireLeader);

  router.get("/workload", (req, res) => {
    const query = z.object({
      period: z.enum(["week", "month"]).default("week"),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD")
    }).parse(req.query);
    const range = periodRange(query.period, query.date);
    const now = new Date().toISOString();
    const rows = db.prepare(`
      SELECT u.id AS memberId, u.name AS memberName, u.is_active AS isActive,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status = 'pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status = 'accepted' THEN 1 ELSE 0 END) AS accepted,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status = 'in_progress' THEN 1 ELSE 0 END) AS inProgress,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status = 'adjustment_requested' THEN 1 ELSE 0 END) AS adjustmentRequested,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status = 'pending' AND t.claim_deadline < ? THEN 1 ELSE 0 END) AS claimOverdue,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status != 'completed' AND t.end_at < ? THEN 1 ELSE 0 END) AS completionOverdue
      FROM users u
      LEFT JOIN assignments a ON a.member_id = u.id AND a.is_active = 1
      LEFT JOIN tasks t ON t.id = a.task_id AND t.archived_at IS NULL AND t.start_at >= ? AND t.start_at < ?
      WHERE u.role = 'member'
      GROUP BY u.id ORDER BY u.is_active DESC, u.name
    `).all(now, now, range.from, range.to);
    res.json({ workload: rows, range });
  });

  return router;
}
