import { readFile } from "node:fs/promises";
import path from "node:path";

function stripWrappingQuotes(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

function parseEnvLine(line) {
  const trimmedLine = line.trim();
  if (!trimmedLine || trimmedLine.startsWith("#")) {
    return null;
  }

  const separatorIndex = trimmedLine.indexOf("=");
  if (separatorIndex <= 0) {
    return null;
  }

  const key = trimmedLine.slice(0, separatorIndex).trim();
  const value = stripWrappingQuotes(trimmedLine.slice(separatorIndex + 1).trim());
  if (!key) {
    return null;
  }

  return { key, value };
}

export async function loadEnvFile(fileName = ".env") {
  const envPath = path.resolve(process.cwd(), fileName);

  try {
    const content = await readFile(envPath, "utf8");
    for (const line of content.split(/\r?\n/u)) {
      const parsed = parseEnvLine(line);
      if (!parsed) {
        continue;
      }

      if (process.env[parsed.key] == null || process.env[parsed.key] === "") {
        process.env[parsed.key] = parsed.value;
      }
    }
  } catch (error) {
    if (error?.code !== "ENOENT") {
      throw error;
    }
  }
}
