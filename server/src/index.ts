import { createApp } from "./app";
import { config } from "./config";
import { createDatabase } from "./db/connection";
import { bootstrapLeader } from "./bootstrap";

const db = createDatabase();
const initialLeader = bootstrapLeader(db);
if (initialLeader) {
  console.log(`初始部长账号：${initialLeader.username}`);
  console.log(`初始部长密码：${initialLeader.password}（仅显示这一次，请登录后修改）`);
}

createApp(db).listen(config.port, config.host, () => {
  console.log(`技术部周末工作台：http://${config.host}:${config.port}`);
});
