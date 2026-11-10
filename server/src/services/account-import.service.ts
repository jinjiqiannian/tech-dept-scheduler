import path from "node:path";
import { TextDecoder } from "node:util";
import ExcelJS from "exceljs";
import iconv from "iconv-lite";
import { parse } from "csv-parse/sync";
import { httpError } from "../middleware/error";

export type ImportAccount = { row: number; name: string; username: string; password: string; role: "leader" | "member" };
export type ImportError = { row: number; message: string };

type SourceRow = { row: number; values: string[] };

const headers = ["姓名", "账号", "初始密码", "角色"];
const usernamePattern = /^[A-Za-z0-9_.-]{3,32}$/;

function decodeCsv(buffer: Buffer): string {
  const content = buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf ? buffer.subarray(3) : buffer;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(content);
  } catch {
    return iconv.decode(content, "gb18030");
  }
}

function parseCsv(buffer: Buffer): SourceRow[] {
  const records = parse(decodeCsv(buffer), { skip_empty_lines: true, info: true, relax_column_count: true }) as unknown as { record: string[]; info: { lines: number } }[];
  return records.map(({ record, info }) => ({ row: info.lines, values: record.map((value) => value.trim()) }));
}

async function parseXlsx(buffer: Buffer): Promise<SourceRow[]> {
  const workbook = new ExcelJS.Workbook();
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  await workbook.xlsx.load(arrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const rows: SourceRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const values = Array.from({ length: row.cellCount }, (_, index) => row.getCell(index + 1).text.trim());
    if (values.some(Boolean)) rows.push({ row: rowNumber, values });
  });
  return rows;
}

export async function parseAccountFile(filename: string, buffer: Buffer): Promise<{ accounts: ImportAccount[]; errors: ImportError[] }> {
  const extension = path.extname(filename).toLowerCase();
  let rows: SourceRow[];
  try {
    if (extension === ".csv") rows = parseCsv(buffer);
    else if (extension === ".xlsx") rows = await parseXlsx(buffer);
    else throw httpError(400, "INVALID_FILE_TYPE", "只支持 .xlsx 或 .csv 文件");
  } catch (error) {
    if (error instanceof Error && "status" in error) throw error;
    throw httpError(400, "INVALID_FILE_CONTENT", "文件无法解析，请使用下载的模板填写");
  }

  if (!rows.length) return { accounts: [], errors: [{ row: 1, message: "文件中没有账号记录" }] };
  const [header, ...dataRows] = rows;
  if (header.values.length !== headers.length || !headers.every((value, index) => header.values[index] === value)) {
    return { accounts: [], errors: [{ row: header.row, message: "表头必须依次为：姓名、账号、初始密码、角色" }] };
  }
  if (!dataRows.length) return { accounts: [], errors: [{ row: header.row, message: "模板中没有账号记录" }] };
  if (dataRows.length > 200) return { accounts: [], errors: [{ row: dataRows[200].row, message: "每次最多导入 200 人" }] };

  const accounts: ImportAccount[] = [];
  const errors: ImportError[] = [];
  const seen = new Map<string, number>();
  for (const row of dataRows) {
    if (row.values.length !== 4) {
      errors.push({ row: row.row, message: "每行必须填写 4 列" });
      continue;
    }
    const [name, username, password, roleText] = row.values;
    if (!name || !username || !password || !roleText) {
      errors.push({ row: row.row, message: "姓名、账号、初始密码和角色都不能为空" });
      continue;
    }
    if (name.length > 50) errors.push({ row: row.row, message: "姓名不能超过 50 字" });
    if (!usernamePattern.test(username)) errors.push({ row: row.row, message: "账号需为 3–32 位字母、数字或 _ . -" });
    if (password.length < 8 || password.length > 128) errors.push({ row: row.row, message: "初始密码需为 8–128 位" });
    if (roleText !== "部员" && roleText !== "部长") errors.push({ row: row.row, message: "角色只能填写“部员”或“部长”" });
    const key = username.toLowerCase();
    const duplicateRow = seen.get(key);
    if (duplicateRow) errors.push({ row: row.row, message: `账号与第 ${duplicateRow} 行重复` });
    else seen.set(key, row.row);
    if (!errors.some((error) => error.row === row.row)) {
      accounts.push({ row: row.row, name, username, password, role: roleText === "部长" ? "leader" : "member" });
    }
  }
  return { accounts, errors: errors.slice(0, 20) };
}
