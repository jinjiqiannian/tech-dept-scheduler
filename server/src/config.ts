import path from "node:path";

const serverDir = path.resolve(__dirname, "..");
const projectDir = path.resolve(serverDir, "..");

export const config = {
  host: process.env.HOST || "127.0.0.1",
  port: Number(process.env.PORT || 3000),
  dataDir: process.env.DATA_DIR || path.join(projectDir, "data"),
  clientDist: path.join(projectDir, "client", "dist"),
  sessionDays: 30,
  maxFileSize: 10 * 1024 * 1024,
  maxFiles: 5,
  cookieSecure: process.env.COOKIE_SECURE === "true"
};
