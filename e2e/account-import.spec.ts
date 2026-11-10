import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";

const leaderPassword = process.env.LEADER_PASSWORD;
if (!leaderPassword) throw new Error("运行前请通过 LEADER_PASSWORD 提供本机部长密码");

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("登录账号", { exact: true }).fill(username);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: "周任务看板" })).toBeVisible();
}

test("批量导入、多部长同权、回滚提示与角色隔离", async ({ page }) => {
  const suffix = Date.now().toString().slice(-7);
  const singleLeader = { name: "测试副部长", username: `pwacct${suffix}l`, password: "password123" };
  const importedMember = { name: "导入部员", username: `pwacct${suffix}m`, role: "部员" };
  const importedLeader = { name: "导入部长", username: `pwacct${suffix}p`, role: "部长" };

  await login(page, "admin", leaderPassword!);
  await page.goto("/members");
  await expect(page.getByRole("heading", { name: "账号管理" })).toBeVisible();

  await page.getByLabel("姓名", { exact: true }).fill(singleLeader.name);
  await page.getByLabel("登录账号", { exact: true }).fill(singleLeader.username);
  await page.getByLabel("初始密码", { exact: true }).fill(singleLeader.password);
  await page.locator(".stack-form").first().locator("select").selectOption("leader");
  await page.getByRole("button", { name: "添加账号", exact: true }).click();
  await expect(page.getByText(`已添加部长 ${singleLeader.name}`)).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载模板" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("账号导入模板.csv");

  const rollbackCsv = `姓名,账号,初始密码,角色\n回滚账号,pwacct${suffix}r,password123,部员\n重复部长,ADMIN,password456,部长`;
  await page.locator(".file-picker input").setInputFiles({ name: "rollback.csv", mimeType: "text/csv", buffer: Buffer.from(rollbackCsv) });
  await page.getByRole("button", { name: "开始导入" }).click();
  await expect(page.getByText("第 3 行：账号已存在于系统中")).toBeVisible();
  await expect(page.locator(".member-directory")).not.toContainText("回滚账号");

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("账号");
  sheet.addRow(["姓名", "账号", "初始密码", "角色"]);
  sheet.addRow([importedMember.name, importedMember.username, "password123", importedMember.role]);
  sheet.addRow([importedLeader.name, importedLeader.username, "password456", importedLeader.role]);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  await page.locator(".file-picker input").setInputFiles({ name: "accounts.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer });
  await page.getByRole("button", { name: "开始导入" }).click();
  await expect(page.getByText("成功导入 2 个账号")).toBeVisible();
  await expect(page.locator(".member-directory")).toContainText(importedMember.name);
  await expect(page.locator(".member-directory")).toContainText(importedLeader.name);

  await page.setViewportSize({ width: 390, height: 844 });
  const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(width.content).toBeLessThanOrEqual(width.viewport);

  await page.getByRole("button", { name: "退出登录" }).first().click();
  await login(page, importedLeader.username, "password456");
  await page.goto("/members");
  await expect(page.getByRole("heading", { name: "账号管理" })).toBeVisible();
  await page.goto("/board");
  await page.getByRole("button", { name: "新建任务" }).click();
  await expect(page.locator(".member-check-grid")).toContainText(importedMember.username);
  await expect(page.locator(".member-check-grid")).not.toContainText(importedLeader.username);
  await expect(page.locator(".member-check-grid")).not.toContainText("admin");
});
