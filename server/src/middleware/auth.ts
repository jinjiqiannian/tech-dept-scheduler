import type { RequestHandler } from "express";
import type { AppDatabase } from "../db/connection";
import { getSessionUser, SESSION_COOKIE } from "../auth/session";
import { httpError } from "./error";

export function requireAuth(db: AppDatabase): RequestHandler {
  return (req, _res, next) => {
    const user = getSessionUser(db, req.cookies?.[SESSION_COOKIE]);
    if (!user) return next(httpError(401, "UNAUTHORIZED", "登录已失效，请重新登录"));
    req.user = user;
    next();
  };
}

export const requireLeader: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(httpError(401, "UNAUTHORIZED", "请先登录"));
  if (req.user.role !== "leader") return next(httpError(403, "FORBIDDEN", "只有部长可以执行此操作"));
  next();
};
