import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("登录账号", { exact: true }).fill(username);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: "周任务看板" })).toBeVisible();
}

test("日历新建任务、带入已有任务与日历内编辑", async ({ page }) => {
  const month = "2026-11";
  const title = "联动测试任务A";
  const secondTitle = "联动测试任务B";

  await login(page, "jsb001", "Tech@2026");
  await page.goto("/calendar");
  await page.getByLabel("选择月份").fill(month);
  await expect(page.locator(".calendar-sheet")).toBeVisible();

  const day = page.locator(".calendar-day:not(.outside)").filter({ hasText: /^20/ });
  await day.click();

  await page.getByRole("button", { name: "在这天安排任务" }).click();
  await expect(page.locator("#modal-title")).toHaveText("新建周末任务");
  const times = page.locator('.modal-sheet input[type="datetime-local"]');
  await expect(times.first()).toHaveValue(`${month}-20T09:00`);
  await expect(times.nth(1)).toHaveValue(`${month}-20T12:00`);

  await page.getByLabel("任务名称").fill(title);
  await page.getByLabel("工作内容与要求").fill("检查设备并完成活动保障");
  await page.getByLabel("地点").fill("大学生活动中心");
  await page.locator(".member-check").filter({ hasText: "@jsb005" }).click();
  await page.getByRole("button", { name: "创建并安排任务" }).click();
  await expect(page.getByText("任务已创建并通知到工作台")).toBeVisible();
  await expect(day).toContainText("1 项任务");
  await expect(page.locator(".day-agenda")).toContainText(title);

  await page.getByRole("button", { name: "在这天安排任务" }).click();
  await expect(page.locator("#modal-title")).toHaveText("新建周末任务");
  await page.locator(".source-task-picker select").selectOption({ index: 1 });
  await expect(page.getByLabel("任务名称")).toHaveValue(title);
  await expect(page.getByLabel("工作内容与要求")).toHaveValue("检查设备并完成活动保障");
  await expect(page.getByLabel("地点")).toHaveValue("大学生活动中心");
  await page.getByLabel("任务名称").fill(secondTitle);
  await page.getByRole("button", { name: "创建并安排任务" }).click();
  await expect(page.getByText("任务已创建并通知到工作台")).toBeVisible();
  await expect(day).toContainText("2 项任务");

  const targetRow = page.locator(".agenda-item.task-agenda").filter({ hasText: title });
  await targetRow.getByRole("button", { name: "编辑任务" }).click();
  await expect(page.locator("#modal-title")).toHaveText("编辑任务");
  await page.locator('.modal-sheet input[type="datetime-local"]').first().fill(`${month}-20T10:00`);
  await page.getByRole("button", { name: "保存任务修改" }).click();
  await expect(page.getByText("任务已更新")).toBeVisible();
  await expect(page.locator(".day-agenda")).toContainText(title);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calendar");
  await expect(page.getByLabel("选择月份")).toBeVisible();
  const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(width.content).toBeLessThanOrEqual(width.viewport);
  await expect(page.getByRole("button", { name: "在这天安排任务" })).toBeVisible();
});
