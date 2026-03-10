import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { formatDateKey, formatTimestampKey } from "./time.js";

const DATA_DIR = path.resolve(process.cwd(), "data");
const SNAPSHOT_DIR = path.join(DATA_DIR, "snapshots");
const REPORT_DIR = path.join(DATA_DIR, "reports");

async function ensureDir(dirPath) {
  await mkdir(dirPath, { recursive: true });
}

export async function ensureDataDirs() {
  await ensureDir(SNAPSHOT_DIR);
  await ensureDir(REPORT_DIR);
}

export function getSnapshotPathByDate(dateKey) {
  return path.join(SNAPSHOT_DIR, `${dateKey}.json`);
}

export function getReportPathByTime(date) {
  return path.join(REPORT_DIR, `${formatTimestampKey(date)}.md`);
}

export async function saveSnapshot(date, rows) {
  const dateKey = formatDateKey(date);
  const snapshotPath = getSnapshotPathByDate(dateKey);
  const payload = {
    fetchedAt: date.toISOString(),
    date: dateKey,
    total: rows.length,
    rows
  };

  await ensureDataDirs();
  await writeFile(snapshotPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return snapshotPath;
}

export async function readSnapshotByDateKey(dateKey) {
  try {
    const content = await readFile(getSnapshotPathByDate(dateKey), "utf8");
    return JSON.parse(content);
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

function resolveSnapshotTime(snapshot, fallbackDateKey) {
  const candidates = [snapshot?.fetchedAt, snapshot?.date, fallbackDateKey]
    .filter(Boolean)
    .map((value) => new Date(value));

  const validDate = candidates.find((candidate) => !Number.isNaN(candidate.getTime()));
  return validDate ?? null;
}

export async function readLatestSnapshotBefore(date) {
  await ensureDataDirs();
  const entries = await readdir(SNAPSHOT_DIR, { withFileTypes: true });

  let latestMatch = null;

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) {
      continue;
    }

    const snapshotPath = path.join(SNAPSHOT_DIR, entry.name);
    const content = await readFile(snapshotPath, "utf8");
    const snapshot = JSON.parse(content);
    const dateKey = entry.name.replace(/\.json$/i, "");
    const snapshotTime = resolveSnapshotTime(snapshot, dateKey);

    if (!snapshotTime || snapshotTime >= date) {
      continue;
    }

    if (!latestMatch || snapshotTime > latestMatch.snapshotTime) {
      latestMatch = {
        snapshot,
        snapshotTime,
        snapshotDateKey: dateKey,
        snapshotPath
      };
    }
  }

  return latestMatch;
}

export async function saveReport(date, markdown) {
  const reportPath = getReportPathByTime(date);
  await ensureDataDirs();
  await writeFile(reportPath, markdown, "utf8");
  return reportPath;
}
