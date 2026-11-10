import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { MulterError } from "multer";

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function httpError(status: number, code: string, message: string): HttpError {
  return new HttpError(status, code, message);
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({ error: { code: "VALIDATION_ERROR", message: error.issues[0]?.message || "输入内容不正确", fields: error.flatten().fieldErrors } });
    return;
  }
  if (error instanceof MulterError) {
    const message = error.code === "LIMIT_FILE_SIZE" ? "单个文件不能超过 10MB" : error.code === "LIMIT_FILE_COUNT" ? "每次最多上传 5 个文件" : "文件上传失败";
    res.status(400).json({ error: { code: error.code, message } });
    return;
  }
  if (error instanceof SyntaxError && "body" in error) {
    res.status(400).json({ error: { code: "INVALID_JSON", message: "请求格式不正确" } });
    return;
  }
  console.error(error);
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "服务暂时不可用" } });
};
