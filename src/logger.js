import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { formatDateKey } from "./time.js";

const LOG_DIR = path.resolve(process.cwd(), "logs");

async function ensureLogDir() {
  await mkdir(LOG_DIR, { recursive: true });
}

function getLogPath(now) {
  return path.join(LOG_DIR, `${formatDateKey(now)}.log`);
}

export async function initLogger() {
  await ensureLogDir();
}

export async function log(message, level = "INFO") {
  const now = new Date();
  const line = `[${now.toISOString()}] [${level}] ${message}`;

  if (level === "ERROR" || level === "WARN") {
    console.error(line);
  } else {
    console.log(line);
  }

  try {
    await ensureLogDir();
    await appendFile(getLogPath(now), `${line}\n`, "utf8");
  } catch (error) {
    console.error(`[${now.toISOString()}] [ERROR] 写日志失败: ${error.message}`);
  }
}
