import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("登录账号", { exact: true }).fill(username);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: "周任务看板" })).toBeVisible();
}

test("看板新建任务可选择已有任务并带入", async ({ page, request }) => {
  const sourceTitle = "看板带入源任务";
  const newTitle = "看板带入新任务";
  const auth = await request.post("/api/auth/login", { data: { username: "jsb001", password: "Tech@2026" } });
  expect(auth.ok()).toBeTruthy();
  const members = await (await request.get("/api/members")).json();
  const memberId = members.members[0].id;
  const created = await request.post("/api/tasks", {
    data: {
      title: sourceTitle,
      description: "源任务工作内容",
      startAt: "2026-11-14T09:00:00+08:00",
      endAt: "2026-11-14T12:00:00+08:00",
      location: "源任务地点",
      claimDeadline: "2026-11-13T10:00:00+08:00",
      requiredCount: 1,
      memberIds: [memberId]
    }
  });
  expect(created.ok()).toBeTruthy();

  await login(page, "jsb001", "Tech@2026");
  await page.getByRole("button", { name: "新建任务" }).click();
  await expect(page.locator("#modal-title")).toHaveText("新建周末任务");
  await expect(page.locator(".source-task-picker select")).toBeVisible({ timeout: 15000 });
  const options = page.locator(".source-task-picker select option");
  await expect(options.filter({ hasText: sourceTitle })).toHaveCount(1);

  await page.locator(".source-task-picker select").selectOption({ label: await options.filter({ hasText: sourceTitle }).first().textContent() as string });
  await expect(page.getByLabel("任务名称")).toHaveValue(sourceTitle);
  await expect(page.getByLabel("工作内容与要求")).toHaveValue("源任务工作内容");
  await expect(page.getByLabel("地点")).toHaveValue("源任务地点");
  await expect(page.locator(".member-check.selected")).toHaveCount(1);
  const startValue = await page.locator('.modal-sheet input[type="datetime-local"]').first().inputValue();
  expect(startValue).toMatch(/T09:00$/);
  expect(startValue.slice(0, 10)).toMatch(/2026-11-0[7-8]/);

  await page.getByLabel("任务名称").fill(newTitle);
  await page.getByRole("button", { name: "创建并安排任务" }).click();
  await expect(page.getByText("任务已创建并通知到工作台")).toBeVisible();
  await expect(page.locator(".task-list")).toContainText(newTitle);
});
