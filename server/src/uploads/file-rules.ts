import path from "node:path";
import { httpError } from "../middleware/error";

const allowed: Record<string, { mimes: string[]; signature?: (data: Buffer) => boolean }> = {
  ".jpg": { mimes: ["image/jpeg"], signature: (data) => data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff },
  ".jpeg": { mimes: ["image/jpeg"], signature: (data) => data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff },
  ".png": { mimes: ["image/png"], signature: (data) => data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  ".webp": { mimes: ["image/webp"], signature: (data) => data.length > 12 && data.subarray(0, 4).toString() === "RIFF" && data.subarray(8, 12).toString() === "WEBP" },
  ".pdf": { mimes: ["application/pdf"], signature: (data) => data.subarray(0, 4).toString() === "%PDF" },
  ".doc": { mimes: ["application/msword"], signature: (data) => data.length > 8 && data[0] === 0xd0 && data[1] === 0xcf && data[2] === 0x11 && data[3] === 0xe0 },
  ".xls": { mimes: ["application/vnd.ms-excel"], signature: (data) => data.length > 8 && data[0] === 0xd0 && data[1] === 0xcf && data[2] === 0x11 && data[3] === 0xe0 },
  ".docx": { mimes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"], signature: isZip },
  ".xlsx": { mimes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], signature: isZip },
  ".zip": { mimes: ["application/zip", "application/x-zip-compressed"], signature: isZip }
};

function isZip(data: Buffer): boolean {
  return data.length > 4 && data[0] === 0x50 && data[1] === 0x4b && [0x03, 0x05, 0x07].includes(data[2]);
}

export function fileTypeAllowed(filename: string, mime: string): boolean {
  const rule = allowed[path.extname(filename).toLowerCase()];
  return Boolean(rule?.mimes.includes(mime));
}

export function validateFileSignatures(files: Express.Multer.File[]): void {
  for (const file of files) {
    const rule = allowed[path.extname(file.originalname).toLowerCase()];
    if (!rule || !file.buffer.length || (rule.signature && !rule.signature(file.buffer))) {
      throw httpError(400, "INVALID_FILE_CONTENT", `文件 ${file.originalname} 的内容与格式不符`);
    }
  }
}
