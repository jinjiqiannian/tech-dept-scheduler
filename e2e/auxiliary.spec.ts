import { expect, test } from "@playwright/test";

const leaderPassword = process.env.LEADER_PASSWORD;
if (!leaderPassword) throw new Error("运行前请通过 LEADER_PASSWORD 提供本机部长密码");

test("通知发布、跨天活动、统计及手机辅助页面", async ({ page }) => {
  const suffix = Date.now().toString().slice(-8);
  const noticeTitle = `周末集合通知 ${suffix}`;
  const activityTitle = `跨天设备联调 ${suffix}`;

  await page.goto("/login");
  await page.getByLabel("登录账号", { exact: true }).fill("admin");
  await page.getByLabel("密码", { exact: true }).fill(leaderPassword!);
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: "周任务看板" })).toBeVisible();

  await page.goto("/notices");
  await page.getByRole("button", { name: "发布通知" }).click();
  await page.getByLabel("通知标题").fill(noticeTitle);
  await page.getByLabel("通知内容").fill("请参加本周末工作的部员提前十分钟到场，并先确认线上任务安排。 ");
  await page.getByRole("button", { name: "立即发布" }).click();
  await expect(page.locator(".notice-list")).toContainText(noticeTitle);

  await page.goto("/calendar");
  const month = await page.getByLabel("选择月份").inputValue();
  await page.getByRole("button", { name: "新增活动" }).click();
  await page.getByLabel("活动名称").fill(activityTitle);
  await page.getByLabel("开始时间").fill(`${month}-15T22:00`);
  await page.getByLabel("结束时间").fill(`${month}-16T02:00`);
  await page.getByLabel("活动地点").fill("大学生活动中心");
  await page.getByRole("button", { name: "保存活动" }).click();
  await expect(page.getByText("部门活动已添加")).toBeVisible();

  const fifteenth = page.locator(".calendar-day:not(.outside)").filter({ hasText: /^15/ });
  await expect(fifteenth).toContainText("项活动");
  await fifteenth.click();
  await expect(page.locator(".day-agenda")).toContainText(activityTitle);
  const sixteenth = page.locator(".calendar-day:not(.outside)").filter({ hasText: /^16/ });
  await expect(sixteenth).toContainText("项活动");
  await sixteenth.click();
  await expect(page.locator(".day-agenda")).toContainText(activityTitle);

  await page.goto("/statistics");
  await expect(page.getByRole("heading", { name: "工作量统计" })).toBeVisible();
  await expect(page.locator(".workload-table")).toBeVisible();
  await page.getByRole("button", { name: "按月统计" }).click();
  await expect(page.locator(".workload-table")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "部门日历" })).toBeVisible();
  const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(width.content).toBeLessThanOrEqual(width.viewport);
  await page.goto("/notices");
  await expect(page.locator(".notice-list")).toContainText(noticeTitle);
});
