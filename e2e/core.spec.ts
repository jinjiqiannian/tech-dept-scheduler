import os from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const leaderPassword = process.env.LEADER_PASSWORD;
if (!leaderPassword) throw new Error("运行前请通过 LEADER_PASSWORD 提供本机部长密码");

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("登录账号", { exact: true }).fill(username);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "进入工作台" }).click();
  if (username === "admin") await expect(page.getByRole("heading", { name: "周任务看板" })).toBeVisible();
  else await expect(page.getByRole("heading", { name: "我的任务" })).toBeVisible();
}

async function logout(page: Page) {
  await page.getByRole("button", { name: "退出登录" }).first().click();
  await expect(page.getByRole("button", { name: "进入工作台" })).toBeVisible();
}

async function openTask(page: Page, title: string) {
  const card = page.locator(".task-card").filter({ hasText: title });
  await expect(card).toBeVisible();
  await card.getByRole("link", { name: title, exact: true }).click();
  await expect(page.locator(".dispatch-detail")).toBeVisible();
}

async function claimAndComplete(page: Page, title: string) {
  await openTask(page, title);
  await page.getByRole("button", { name: "确认领取任务" }).click();
  await page.getByRole("button", { name: "开始工作，转为进行中" }).click();
  await page.getByRole("button", { name: "标记为已完成" }).click();
  await expect(page.getByText("这项工作已完成，仍可补充成果说明与附件。")).toBeVisible();
}

test("部长排人、部员领取调整换人、进度与成果完整闭环", async ({ page }) => {
  const suffix = Date.now().toString().slice(-8);
  const users = [
    { name: "测试甲", username: `pw${suffix}a`, password: "password123" },
    { name: "测试乙", username: `pw${suffix}b`, password: "password123" },
    { name: "测试丙", username: `pw${suffix}c`, password: "password123" }
  ];
  const title = `周末设备保障 ${suffix}`;

  await login(page, "admin", leaderPassword!);
  await page.goto("/members");
  for (const user of users) {
    await page.getByLabel("姓名", { exact: true }).fill(user.name);
    await page.getByLabel("登录账号", { exact: true }).fill(user.username);
    await page.getByLabel("初始密码", { exact: true }).fill(user.password);
    await page.getByRole("button", { name: "添加成员账号" }).click();
    await expect(page.getByText(`已添加部员 ${user.name}`)).toBeVisible();
  }

  await page.goto("/board");
  await page.getByRole("button", { name: "新建任务" }).click();
  await page.getByLabel("任务名称").fill(title);
  await page.getByLabel("工作内容与要求").fill("检查音响、话筒与备用线材，活动结束后完成设备归位。 ");
  await page.getByLabel("地点").fill("大学生活动中心");
  await page.locator(".count-input input").fill("2");
  await page.locator(".member-check").filter({ hasText: users[0].username }).click();
  await page.locator(".member-check").filter({ hasText: users[1].username }).click();
  await page.getByRole("button", { name: "创建并安排任务" }).click();
  await expect(page.locator(".task-card").filter({ hasText: title })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await logout(page);
  await login(page, users[0].username, users[0].password);
  const firstCard = page.locator(".task-card").filter({ hasText: title });
  await expect(firstCard).toContainText("大学生活动中心");
  await expect(firstCard).toContainText(`搭档：${users[1].name}`);
  await openTask(page, title);
  await expect(page.getByText(users[1].name, { exact: true })).toBeVisible();
  const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(width.content).toBeLessThanOrEqual(width.viewport);
  await page.screenshot({ path: path.join(os.tmpdir(), "tech-scheduler-mobile.png"), fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "确认领取任务" }).click();
  await page.getByRole("button", { name: "开始工作，转为进行中" }).click();
  await page.getByRole("button", { name: "标记为已完成" }).click();
  await page.getByLabel("成果说明").fill("设备检查与归位已完成，备用线材已放回储物柜。");
  await page.getByRole("button", { name: "保存成果说明" }).click();
  await expect(page.getByText("成果说明已保存")).toBeVisible();

  await logout(page);
  await login(page, users[1].username, users[1].password);
  const secondCard = page.locator(".task-card").filter({ hasText: title });
  await secondCard.getByRole("button", { name: "申请调整" }).click();
  await page.getByLabel("调整原因").fill("与课程时间冲突，无法按原安排参加。 ");
  await page.getByRole("button", { name: "提交调整申请" }).click();
  await expect(page.getByText("调整申请已提交")).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await logout(page);
  await login(page, "admin", leaderPassword!);
  const requestRow = page.locator(".request-row").filter({ hasText: title });
  await requestRow.getByRole("button", { name: "处理申请" }).click();
  await page.getByRole("button", { name: "更换人员" }).click();
  await page.getByLabel("接替部员").selectOption({ label: `${users[2].name}（@${users[2].username}）` });
  await page.getByRole("button", { name: "确认处理" }).click();
  await expect(page.getByText("已更换人员")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await logout(page);
  await login(page, users[2].username, users[2].password);
  await claimAndComplete(page, title);

  await page.setViewportSize({ width: 1280, height: 800 });
  await logout(page);
  await login(page, "admin", leaderPassword!);
  await openTask(page, title);
  await expect(page.getByText("全员已完成")).toBeVisible();
  await expect(page.locator(".member-output").filter({ hasText: users[0].name }).locator("textarea")).toHaveValue("设备检查与归位已完成，备用线材已放回储物柜。");
});
