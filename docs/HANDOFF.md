# 技术部周末任务安排系统 · 开发交接文档

更新日期：2026-11-10
交接对象：后续继续开发/维护的开发者
运行状态：本机可运行；未部署公网；当前无 Git 版本库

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

---

## 4. 账号与初始化

- 首次启动且数据库中没有部长时，`server/src/bootstrap.ts` 自动创建 `admin`，随机密码**只在控制台打印一次**，不落盘、不可找回。
- 之后新增部长/部员：账号管理页单个添加，或 Excel/CSV 批量导入。
- 初始密码统一为部门约定值，已通过 `技术部账号导入名单.xlsx` 分发给成员；该文件含明文密码，分发完成后应删除或转存密码管理器（当前仍在项目根目录）。
- 部员账号格式为 `jsb001`…`jsb028`，由名单序号生成。
- 若 `admin` 密码丢失：没有重置接口，需要直接操作数据库（见第 9 节）或删除 `data/` 重建（会丢失全部数据）。

---

## 5. 数据与业务规则（改代码前必读）

### 5.1 表结构

`users`、`sessions`、`tasks`、`assignments`、`adjustment_requests`、`deliverables`、`attachments`、`notices`、`activities`。

**没有迁移框架**：`schema.ts` 只用 `CREATE TABLE IF NOT EXISTS`。新增/修改字段不会自动生效到已有库。后续改表需要手动写迁移脚本，或备份后重建库。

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
- 没有任务删除/取消接口；任务只能编辑。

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
- **登录没有失败次数限制**，存在暴力尝试风险，部署公网前应补。

### 5.6 文件上传

- 成果附件：单文件 10MB、一次最多 5 个，扩展名 + MIME + 文件头三重校验，随机文件名存 `data/uploads/`。
- 下载走 `/api/attachments/:id/download` 鉴权，上传目录**不能**作为静态目录暴露。
- 账号导入文件：2MB、最多 200 行、只走内存不落盘；任一行错误整批回滚并返回行号。

---

## 6. 接口一览

| 前缀 | 主要接口 |
| --- | --- |
| `/api/auth` | `POST /login`、`POST /logout`、`GET /me`、`POST /change-password` |
| `/api/members` | `GET /`（默认只返回部员，`?includeLeaders=1` 返回全部）、`POST /`、`POST /import`、`PATCH /:id/status` |
| `/api/tasks` | `GET /`（支持 from/to）、`POST /`、`GET /:id`、`PUT /:id`、`POST /:id/copy`、`GET /:id/adjustments` |
| `/api/assignments` | `POST /:id/accept`、`PATCH /:id/progress`、`POST /:id/adjustment-requests`、`GET/PUT /:id/deliverable`、`POST /:id/deliverable/attachments`、`DELETE /:id/deliverable/attachments/:attachmentId` |
| `/api/adjustment-requests` | `GET /`、`POST /:id/reject`、`POST /:id/reschedule`、`POST /:id/replace` |
| `/api/attachments` | `GET /:id/download` |
| `/api/notices` `/api/activities` `/api/calendar` `/api/statistics` | 通知与活动 CRUD、月历、`GET /workload?period=week|month&date=YYYY-MM-DD` |

错误格式统一为 `{ error: { code, message, fields?, details? } }`；`details` 用于导入的行级错误。前端 `ApiError` 已覆盖 401/403/409 提示。

---

## 7. 测试

```powershell
npm test        # 服务端 Vitest + Supertest，9 个文件 27 项，当前全绿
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

1. **没有 Git 仓库**：建议先 `git init` 并提交当前版本，再动代码。`.gitignore` 已包含 `node_modules/`、`dist/`、`data/`、`.env`。
2. **未部署**：只监听 `127.0.0.1`，手机微信打开 `127.0.0.1` 无效。上线需确定云主机/内网穿透、改为 `HOST=0.0.0.0`、开启 HTTPS 并设置 `COOKIE_SECURE=true`，同时补登录限流。
3. **无任务删除/取消**：误建任务只能编辑，不能作废。
4. **部长不能重置部员密码**：成员忘记密码只能重建账号，会丢失历史任务归属。
5. **无迁移机制**：改表结构前必须自行准备迁移。
6. **跨天任务只在结束日显示**（用户已确认可接受，若需要再改）。
7. 其他未做：通知已读、微信推送、成员删除、列表分页、过期会话清理任务。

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

验证状态：服务端 27 项测试通过；日历联动、看板带入、批量导入均做过 Playwright 真实浏览器验收；验收数据已清理，仅保留真实账号与两条"运动会"任务。
