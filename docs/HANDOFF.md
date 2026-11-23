# 技术部周末任务安排系统 · 开发交接文档

更新日期：2026-11-10
交接对象：后续继续开发/维护的开发者
运行状态：本机可运行；未部署公网；已有 Git 版本库（基线提交 `b233d38`）

---

## 1. 项目是什么

学生会技术部的周末工作安排系统。核心闭环：

```text
部长周中预分配任务（多人、地点、时间、领取截止）
  → 部员确认领取 / 申请调整
  → 部长驳回 / 改期 / 换人
  → 部员更新进度（待开始 → 进行中 → 已完成）+ 提交成果与附件
  → 部长查看进度、成果、通知、日历、工作量统计
```

设计依据（已获用户批准，勿擅自扩大范围）：

- `docs/superpowers/specs/2026-11-04-weekend-work-scheduler-design.md`
- `docs/superpowers/specs/2026-11-05-account-import-design.md`

---

## 2. 技术与目录

- 前端：React 19 + Vite 6 + TypeScript + react-router-dom v6，无 UI 框架，样式集中在 `client/src/styles.css`
- 后端：Express 4 + better-sqlite3（同步事务）+ zod + multer
- 数据：SQLite 单文件 `data/app.sqlite`，附件在 `data/uploads/`
- Node：v24（better-sqlite3 是原生模块，换 Node 大版本需重新 `npm install`）

```text
client/src/
  api/client.ts          # fetch 封装、ApiError（含 details 行级错误）
  auth/AuthContext.tsx   # 会话恢复、登录、改密后强制重登
  components/            # TaskForm、TaskCard、AdjustmentModal、DeliverablePanel 等
  pages/                 # LeaderDashboard、MemberTasksPage、TaskDetailPage、CalendarPage、
                         # MembersPage、NoticesPage、StatisticsPage、AccountPage
  utils/date.ts          # 本地时间 ↔ ISO UTC 转换
server/src/
  app.ts                 # 中间件顺序、路由挂载、SPA 静态回退
  config.ts              # HOST/PORT/DATA_DIR/COOKIE_SECURE
  db/schema.ts           # 全部建表语句（启动时 CREATE TABLE IF NOT EXISTS）
  db/connection.ts       # 打开库、foreign_keys/WAL/busy_timeout
  auth/                  # scrypt 密码哈希、会话令牌（SHA-256 入库）
  middleware/auth.ts     # requireAuth / requireLeader
  services/task.service.ts           # 任务 CRUD、列表裁剪、复制
  services/assignment.service.ts     # 领取、进度、调整处理（事务 + 版本号）
  services/account-import.service.ts # xlsx/csv 解析与逐行校验
  services/deliverable.service.ts    # 成果 upsert
  uploads/file-rules.ts  # 扩展名 + MIME + 文件头校验
  routes/*.routes.ts     # REST 接口
e2e/                     # Playwright 端到端验收
docs/superpowers/specs/  # 两份设计文档
```

---

## 3. 本地运行

```powershell
npm install          # 根目录，npm workspaces
npm run build        # 前端 tsc + vite build，再编译 server
$env:PORT='3100'     # 本机 3000 端口被其他程序占用；不设置则默认 3000
npm start            # 只启动 Express，同时托管 client/dist
```

开发模式（Vite 5173 代理 /api 到 3000）：

```powershell
npm run dev          # 注意：代理固定指向 3000，如改端口需同步改 client/vite.config.ts
```

浏览器打开 `http://127.0.0.1:3100`。

**当前状态**：交接时服务未在运行，按上面三步启动即可；数据库文件已保留。

**重要**：`npm start` 是前台进程，终端关闭/会话结束即停止。若要让服务长期可用，需要注册 Windows 服务或使用计划任务，目前没有做。

**Node 版本必须是 24**：`better-sqlite3` 是按 Node 24（NODE_MODULE_VERSION 137）编译的原生模块。本机同时装了 Node 22（WorkBuddy 自带的 `~/.workbuddy-ai/binaries/node`）和 Node 24（`C:\Program Files\nodejs`），如果命令行先命中 Node 22，会报 `NODE_MODULE_VERSION 127` 并且 8 个测试文件全挂、`npm start` 起不来。确认方式：`node -v` 应为 v24.x；不对就改用 `C:\Program Files\nodejs\npm.cmd`，或 `npm rebuild better-sqlite3` 重编。

---

## 4. 账号与初始化

- 首次启动且数据库中没有部长时，`server/src/bootstrap.ts` 自动创建 `admin`，随机密码**只在控制台打印一次**，不落盘、不可找回。
- 之后新增部长/部员：账号管理页单个添加，或 Excel/CSV 批量导入。
- 初始密码统一为部门约定值，已通过 `技术部账号导入名单.xlsx` 分发给成员；该文件含明文密码，分发完成后应删除或转存密码管理器（当前仍在项目根目录）。
- 部员账号格式为 `jsb001`…`jsb028`，由名单序号生成。
- 若某个账号密码丢失：由**其他**部长在「账号管理」页点「重置密码」即可，无需重建账号。只有「唯一一个部长账号自己忘了密码」才需要直接操作数据库（见第 9 节）或删除 `data/` 重建（会丢失全部数据）。

---

## 5. 数据与业务规则（改代码前必读）

### 5.1 表结构

`users`、`sessions`、`tasks`、`assignments`、`adjustment_requests`、`deliverables`、`attachments`、`notices`、`activities`。

**迁移机制**：`schema.ts` 只用 `CREATE TABLE IF NOT EXISTS`，对已有库不生效。新增列必须同时做两件事：

1. 在 `schema.ts` 的建表语句里加上该列（保证新库正确）；
2. 在 `connection.ts` 的 `columnMigrations` 数组里登记一条（启动时 `PRAGMA table_info` 检查后 `ALTER TABLE`，幂等）。

只做第 1 步会导致老库缺列、运行时报 "no such column"。`tasks.archived_at` 就是这么加的，可作模板。`columnDrops` 负责清理废弃列（如曾经短暂用过的 `tasks.status`）。改列类型仍需手写迁移脚本。

### 5.2 人员安排状态机

```text
pending ──accept──> accepted ──progress──> in_progress ──progress──> completed
   │
   └──request-adjustment──> adjustment_requested
            ├── reject ──> pending
            ├── reschedule（整任务所有有效安排重置为 pending）
            └── replace（旧安排 is_active=0，新安排 pending）
```

- 所有状态变更在 `db.transaction` 内完成，并用 `assignments.version` 做乐观锁，不匹配返回 409。
- 换人不删除旧记录，只置 `is_active=0`；统计与列表只看有效安排。
- 任务整体完成 = 所有有效安排均为 `completed`，不单独存状态。
- 逾期是读取时按当前时间动态计算（`claimOverdue` / `completionOverdue`），不写库。

### 5.3 任务约束

- `requiredCount` 必须等于 `memberIds.length`（服务端强校验，前后端都提示）。
- `startAt < endAt`；领取截止可以晚于开始时间，只用于提醒和逾期判断，不阻止领取。
- 改期或改人员时，若存在 `in_progress`/`completed` 安排则拒绝（409 `TASK_STARTED`）；存在待处理调整申请时拒绝（409 `ADJUSTMENT_PENDING`）。
- 任务可以编辑、**归档**（5.3.1）或**彻底删除**（5.3.2）。删除不可恢复，只给部长用。

### 5.3.1 任务归档（收起，不是删除）

- `tasks.archived_at` 是时间戳，`NULL` 表示任务还在看板上；非空即"已归档"（相当于这件事已经处理完了）。
- 归档不动任务内容与人员安排，因此**已完成的成果记录不会被删**；恢复后原状态原样回来。
- 归档时在同一个事务里做三件事：写 `archived_at`、把该任务下 `decision='pending'` 的调整申请自动驳回（备注"任务已归档，申请自动关闭"）、把 `adjustment_requested` 的安排退回 `pending`。否则恢复任务后，部员会卡在一个没有待处理申请的 `adjustment_requested` 状态里。
- 归档后：部员仍能在列表和详情里看到这张单子（标记"已归档"），但领取/更新进度/申请调整一律 409 `TASK_ARCHIVED`；逾期徽章不再显示；编辑任务返回 409 `TASK_ARCHIVED`。
- 归档后：月历不显示、工作量统计不计入、看板汇总（任务总数/所需人次/待领取/调整申请）不计入。
- 看板默认**隐藏**已归档任务，标题右侧出现「已归档 N」按钮，点开只看归档任务，卡片置灰并带「恢复任务」。
- 接口幂等性：重复归档 409 `TASK_ALREADY_ARCHIVED`；对未归档任务调用恢复 409 `TASK_NOT_ARCHIVED`。

### 5.3.2 任务彻底删除（不可恢复）

- `DELETE /api/tasks/:id`，仅部长。删除范围：任务行、该任务所有人员安排、成果、附件行、**磁盘上的附件文件**、以及相关的调整申请。
- 删除顺序不能随便改：`adjustment_requests` 没有 `ON DELETE CASCADE`，必须先显式删除，否则删 `tasks` 级联到 `assignments` 时会撞外键约束（`foreign_keys=ON`）。
- 附件文件在**事务提交之后**才删，避免事务回滚出现"记录还在、文件没了"。
- 前端用 `ConfirmModal` 的 `tone="danger"`（实心红按钮 + 红色警示区），文案里明确写出会删掉哪些东西，并提示"只想收起请用归档"。
- 删除后任务从看板、日历、统计里彻底消失，部员访问详情返回 404。

### 5.4 时间

- 全部以 ISO UTC 字符串存库和传输；前端 `datetime-local` 用 `utils/date.ts` 转本地时区。
- 逾期判断依赖 ISO 字符串可比较性，改动时间格式前必须确认。
- 日历中任务标在**结束日**；部门活动按开始日到结束日跨天显示。跨天任务逐日显示未实现。
- 统计按任务 `start_at` 落入周/月区间聚合。

### 5.5 权限

- 会话：`tech_session` HttpOnly Cookie，30 天，库里只存令牌 SHA-256。
- 密码：`scrypt` 加盐（设计文档写的是 Argon2id，**实现与文档不一致**，以代码为准）。
- 部员的数据过滤在服务端完成（任务列表、详情、日历、附件下载都按 `member_id` 校验），不依赖前端隐藏按钮。
- 部长同权；不能停用自己，不能停用最后一名启用中的部长。
- 密码重置：部长可以重置任何**其他人**的密码（含其他部长），重置后 `session_version + 1` 并删除该账号全部会话，立即掉线。**不能重置自己**（409 `RESET_SELF`），自己的密码必须走 `POST /api/auth/change-password` 校验原密码，避免绕过原密码校验。
- **登录没有失败次数限制**，存在暴力尝试风险，部署公网前应补。

### 5.5.1 视觉规范（改样式前先看这里）

所有颜色、圆角都走 `client/src/styles.css` 顶部的 CSS 变量，不要在组件里写死色值。

- **状态色**：`--st-{pending|accepted|progress|done|archived|danger}-{fg|bg|line}`，统一是"浅底 + 深字 + 细描边"。状态色只表达状态，不做装饰；归档用灰不用红（归档不是错误）。
- **圆角**：`--r-control`（按钮/输入框 6px）、`--r-card`（卡片/面板 10px）、`--r-modal`（弹窗 12px）。
- **大屏档**：`@media (min-width: 1600px)` 只放大字号与容器（正文 +1px、卡片标题 22px、容器 1600px）。已覆盖看板、成员、日历（格子 94px / 事件 11px）、统计表（13px）、通知与详情。手机端不受影响。
- **任务卡片栅格**：`repeat(auto-fill, minmax(380px, 1fr))`。1707px 下 3 列、1366px 下 2 列、手机 1 列，靠容器宽度自动决定，不要再写死列数。
- **动效**：入场动画只用 `opacity`，**不要用 `transform`**——带 transform 的祖先会让后代 `position: fixed` 以它为参照，弹窗遮罩会盖不满窗口（这个坑已经踩过一次）。
- **窄屏按钮**：`.button` 已设 `white-space: nowrap`；卡片里的删除用 `.icon-button-compact`（36px 图标按钮），避免四个按钮把文字挤成两行。
- **日历工具栏**：标题区是纵向 flex（eyebrow 在上、月份在下）；`max-width: 559px` 时月份选择器 `order: 5` 独占一行，否则会挤在标题和"下一月"之间。

### 5.6 文件上传

- 成果附件：单文件 10MB、一次最多 5 个，扩展名 + MIME + 文件头三重校验，随机文件名存 `data/uploads/`。
- 下载走 `/api/attachments/:id/download` 鉴权，上传目录**不能**作为静态目录暴露。
- 账号导入文件：2MB、最多 200 行、只走内存不落盘；任一行错误整批回滚并返回行号。

---

## 6. 接口一览

| 前缀 | 主要接口 |
| --- | --- |
| `/api/auth` | `POST /login`、`POST /logout`、`GET /me`、`POST /change-password` |
| `/api/members` | `GET /`（默认只返回部员，`?includeLeaders=1` 返回全部）、`POST /`、`POST /import`、`PATCH /:id/status`、`POST /:id/reset-password` |
| `/api/tasks` | `GET /`（支持 from/to）、`POST /`、`GET /:id`、`PUT /:id`、`POST /:id/copy`、`POST /:id/archive`、`POST /:id/restore`、`DELETE /:id`、`GET /:id/adjustments` |
| `/api/assignments` | `POST /:id/accept`、`PATCH /:id/progress`、`POST /:id/adjustment-requests`、`GET/PUT /:id/deliverable`、`POST /:id/deliverable/attachments`、`DELETE /:id/deliverable/attachments/:attachmentId` |
| `/api/adjustment-requests` | `GET /`、`POST /:id/reject`、`POST /:id/reschedule`、`POST /:id/replace` |
| `/api/attachments` | `GET /:id/download` |
| `/api/notices` `/api/activities` `/api/calendar` `/api/statistics` | 通知与活动 CRUD、月历、`GET /workload?period=week|month&date=YYYY-MM-DD` |

错误格式统一为 `{ error: { code, message, fields?, details? } }`；`details` 用于导入的行级错误。前端 `ApiError` 已覆盖 401/403/409 提示。

---

## 7. 测试

```powershell
npm test        # 服务端 Vitest + Supertest，11 个文件 36 项，当前全绿
npm run build   # 前端类型检查 + 生产构建 + 服务端编译
npm run test:e2e  # Playwright，默认连 http://127.0.0.1:3100
```

E2E 现状与坑：

- 使用 `channel: "msedge"`（本机无 Chrome，Playwright 浏览器下载被网络阻断）。
- `smoke` / `auxiliary` / `core` / `account-import` 需要 `LEADER_PASSWORD` 环境变量（即 admin 当前密码），例如：
  ```powershell
  $env:LEADER_PASSWORD='<当前 admin 密码>'; npm run test:e2e
  ```
- `calendar-link` / `board-link` 硬编码使用 `jsb001 / Tech@2026`，换密码或换环境会失败。
- 部分用例会写入真实数据库（账号、任务），**没有自动清理**。跑完需手工删除测试数据，否则会出现在正式看板里。
- `e2e/*.spec.ts` 内的账号密码属于测试凭据，正式部署前应改为环境变量。

---

## 8. 已知缺口与建议优先级

1. **未部署**：只监听 `127.0.0.1`，手机微信打开 `127.0.0.1` 无效。上线需确定云主机/内网穿透、改为 `HOST=0.0.0.0`、开启 HTTPS 并设置 `COOKIE_SECURE=true`，同时补登录限流。
2. **跨天任务只在结束日显示**（用户已确认可接受，若需要再改）。
3. **成员不能删除**，只能停用（停用已足够：历史任务归属会保留）。
4. 其他未做：通知已读、微信推送、列表分页、过期会话清理任务。

已完成（原缺口 3/4/5 已关闭）：

- ~~无任务删除/取消~~ → 已改为任务归档 + 恢复（5.3.1）；需要清掉误建任务时用彻底删除（5.3.2）。
- ~~部长不能重置部员密码~~ → 已加 `POST /api/members/:id/reset-password`。
- ~~无迁移机制~~ → `connection.ts` 的 `columnMigrations` 提供幂等的加列迁移。
- ~~没有 Git 仓库~~ → 已 `git init`，首个提交为版本基线。

---

## 9. 运维速查

- 备份（**先停服务**，避免 WAL 不一致）：复制 `data/app.sqlite`、`data/app.sqlite-wal`、`data/app.sqlite-shm` 与 `data/uploads/`。
- 查看账号：`node -e "..."` 或任意 SQLite 工具打开 `data/app.sqlite`，查询 `users` 表（`role`、`is_active`）。
- 紧急重置部长密码：用 SQLite 工具写入新的 scrypt 哈希（格式 `scrypt$salt$hash`，可用 `server/src/auth/password.ts` 的 `hashPassword` 生成），并递增 `session_version` 让旧会话失效。
- 换端口：`$env:PORT='xxxx'; npm start`；开发模式还需改 `client/vite.config.ts` 的代理地址。

---

## 10. 建议技能（新会话可直接使用）

- `minimal-development`：本项目改动必须小步、单文件、每步构建验证。
- `brainstorming`：新增功能前先确认需求边界（用户明确要求"先说清再改"）。
- `TRAE-browseruse` 或直接 Playwright：改动前端后做真实浏览器验收。
- `office-plugin:xlsx`：处理名单、导入表、统计导出。
- `TRAE-debugger`：只在需要运行时证据的疑难问题使用。
- `TRAE-code-review` / `TRAE-security-review`：上线前审查权限与上传逻辑。

---

## 11. 近期改动记录（便于理解当前形态）

1. 初始版本：任务、领取/调整、进度、成果、通知、日历、统计、成员管理。
2. 账号批量导入 + 多部长同权 + 最后一名部长保护 + 名单分组展示。
3. 日历与任务联动：日历内直接建任务、从已有任务带入、日历内编辑任务。
4. 周任务看板同步支持"从已有任务带入"，新建任务默认落在当前周的周六。
5. 任务归档 / 恢复 + 彻底删除（2026-11-12）：`tasks.archived_at` 时间戳 + 幂等加列迁移；归档自动关闭待处理调整申请；日历/统计/汇总排除归档任务；看板默认隐藏、可切换查看并恢复。
6. 部长重置他人密码（2026-11-10）：重置即踢下线，禁止对自己使用。

验证状态：服务端 36 项测试通过（原 27 项 + 归档 4 项 + 彻底删除 2 项 + 重置密码 3 项）；任务归档与恢复、重置密码均在 Playwright 真实浏览器里验收过（桌面 1707×1067 / 手机 390px）。

**前端交互约定（重要）**：所有二次确认一律用页面内的 `ConfirmModal`，**禁止使用 `window.confirm`**。原因：原生弹窗样式不可控，且在自动化/内嵌浏览器里会被直接拦掉（用户点了等于取消，表现为"点了没反应"）。同理，`Modal` 组件通过 `createPortal` 挂到 `document.body`——页面容器 `.page` 的入场动画带 `transform`，会让 `position: fixed` 以它为参照，遮罩只能盖住内容区而不是整个窗口。
