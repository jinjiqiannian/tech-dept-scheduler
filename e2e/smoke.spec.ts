import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";

const leaderPassword = process.env.LEADER_PASSWORD;
if (!leaderPassword) throw new Error("运行前请通过 LEADER_PASSWORD 提供本机部长密码");

test("干净系统健康检查与部长登录", async ({ page, request }) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  await page.goto("/login");
  await page.getByLabel("登录账号", { exact: true }).fill("admin");
  await page.getByLabel("密码", { exact: true }).fill(leaderPassword!);
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: "周任务看板" })).toBeVisible();
  await expect(page.getByText("这一周还没有任务")).toBeVisible();
  await page.screenshot({ path: path.join(os.tmpdir(), "tech-scheduler-desktop.png"), fullPage: true, animations: "disabled" });
});
