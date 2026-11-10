import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import iconv from "iconv-lite";
import { parseAccountFile } from "./account-import.service";

const validCsv = "姓名,账号,初始密码,角色\n林晓,linxiao,password123,部员\n张敏,zhangmin,password456,部长";

describe("账号文件解析", () => {
  it("解析 UTF-8 与常见中文编码 CSV 的混合角色", async () => {
    const utf8 = await parseAccountFile("accounts.csv", Buffer.from(validCsv, "utf8"));
    expect(utf8.errors).toEqual([]);
    expect(utf8.accounts.map((item) => item.role)).toEqual(["member", "leader"]);
    const gbk = await parseAccountFile("accounts.csv", iconv.encode(validCsv, "gbk"));
    expect(gbk.errors).toEqual([]);
    expect(gbk.accounts[0].name).toBe("林晓");
  });

  it("读取真实 xlsx 第一个工作表", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("账号");
    sheet.addRow(["姓名", "账号", "初始密码", "角色"]);
    sheet.addRow(["陈宇", "chenyu", "password123", "部员"]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const result = await parseAccountFile("accounts.xlsx", buffer);
    expect(result.errors).toEqual([]);
    expect(result.accounts).toEqual([{ row: 2, name: "陈宇", username: "chenyu", password: "password123", role: "member" }]);
  });

  it("返回错误行号并识别文件内重复账号", async () => {
    const result = await parseAccountFile("accounts.csv", Buffer.from(`${validCsv}\n重复账号,LINXIAO,password123,部员`));
    expect(result.errors).toEqual([{ row: 4, message: "账号与第 2 行重复" }]);
    expect(result.accounts).toHaveLength(2);
  });

  it("拒绝错误表头和无效角色", async () => {
    const header = await parseAccountFile("accounts.csv", Buffer.from("名字,账号,初始密码,角色\n林晓,linxiao,password123,部员"));
    expect(header.errors[0].row).toBe(1);
    const role = await parseAccountFile("accounts.csv", Buffer.from("姓名,账号,初始密码,角色\n林晓,linxiao,password123,管理员"));
    expect(role.errors).toEqual([{ row: 2, message: "角色只能填写“部员”或“部长”" }]);
  });
});
