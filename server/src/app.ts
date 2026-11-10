import fs from "node:fs";
import path from "node:path";
import express from "express";
import cookieParser from "cookie-parser";
import type { AppDatabase } from "./db/connection";
import { authRoutes } from "./routes/auth.routes";
import { memberRoutes } from "./routes/member.routes";
import { taskRoutes } from "./routes/task.routes";
import { assignmentRoutes } from "./routes/assignment.routes";
import { adjustmentRoutes } from "./routes/adjustment.routes";
import { deliverableRoutes } from "./routes/deliverable.routes";
import { attachmentRoutes } from "./routes/attachment.routes";
import { noticeRoutes } from "./routes/notice.routes";
import { activityRoutes, calendarRoutes } from "./routes/calendar.routes";
import { statisticsRoutes } from "./routes/statistics.routes";
import { errorHandler } from "./middleware/error";
import { config } from "./config";

export function createApp(db: AppDatabase) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api/auth", authRoutes(db));
  app.use("/api/members", memberRoutes(db));
  app.use("/api/tasks", taskRoutes(db));
  app.use("/api/assignments", assignmentRoutes(db));
  app.use("/api/adjustment-requests", adjustmentRoutes(db));
  app.use("/api/assignments", deliverableRoutes(db));
  app.use("/api/attachments", attachmentRoutes(db));
  app.use("/api/notices", noticeRoutes(db));
  app.use("/api/activities", activityRoutes(db));
  app.use("/api/calendar", calendarRoutes(db));
  app.use("/api/statistics", statisticsRoutes(db));

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "接口不存在" } });
  });

  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist, { index: false }));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(config.clientDist, "index.html"));
    });
  }
  app.use(errorHandler);
  return app;
}
