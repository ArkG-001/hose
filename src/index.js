import { loadEnvFile } from "./env.js";
import { fetchAllRooms } from "./api.js";
import { findNewRooms } from "./diff.js";
import { initLogger, log } from "./logger.js";
import { buildReportMarkdown } from "./markdown.js";
import { notifyJobFailure, notifyJobSuccess } from "./notify.js";
import {
  ensureDataDirs,
  readLatestSnapshotBefore,
  saveReport,
  saveSnapshot
} from "./storage.js";
import { formatDisplayTime, getNextRunTime, sleep } from "./time.js";

export async function runJob(runTime = new Date()) {
  await log(`开始抓取房源，执行时间 ${formatDisplayTime(runTime)}`);

  await ensureDataDirs();
  const comparisonSnapshotInfo = await readLatestSnapshotBefore(runTime);
  const comparisonSnapshot = comparisonSnapshotInfo?.snapshot ?? null;
  const { rows, totalPages, records } = await fetchAllRooms(50, {
    onRetry: ({ page, attempt, nextDelayMs, message }) =>
      log(`第 ${page} 页请求失败，第 ${attempt} 次重试前等待 ${nextDelayMs}ms：${message}`, "WARN")
  });
  const newRooms = comparisonSnapshot ? findNewRooms(rows, comparisonSnapshot.rows ?? []) : [];

  const snapshotPath = await saveSnapshot(runTime, rows);
  const reportMarkdown = buildReportMarkdown({
    runTime,
    todayTotal: rows.length,
    comparisonSnapshotDateKey: comparisonSnapshotInfo?.snapshotDateKey ?? "",
    comparisonSnapshotExists: Boolean(comparisonSnapshot),
    newRooms
  });
  const reportPath = await saveReport(runTime, reportMarkdown);

  await log(`抓取完成，共 ${rows.length} 条房源，接口记录数 ${records}，总页数 ${totalPages}`);
  await log(`快照已保存到 ${snapshotPath}`);
  await log(`新增房源 ${newRooms.length} 条，报告已保存到 ${reportPath}`);

  return {
    rows,
    newRooms,
    snapshotPath,
    reportPath
  };
}

async function runJobWithNotifications(runTime, phase) {
  try {
    const result = await runJob(runTime);
    await notifyJobSuccess({
      runTime,
      totalRooms: result.rows.length,
      newRooms: result.newRooms,
      snapshotPath: result.snapshotPath,
      reportPath: result.reportPath
    });
    return result;
  } catch (error) {
    await notifyJobFailure({ runTime, error, phase });
    throw error;
  }
}

async function waitUntilNextRun() {
  const nextRun = getNextRunTime(new Date());
  const waitMs = nextRun.getTime() - Date.now();
  await log(`下一次执行时间 ${formatDisplayTime(nextRun)}，等待 ${Math.ceil(waitMs / 1000)} 秒`);
  await sleep(waitMs);
}

async function runScheduler({ runImmediately = false } = {}) {
  if (runImmediately) {
    const runTime = new Date();
    try {
      await runJobWithNotifications(runTime, "startup");
    } catch (error) {
      await log(`立即执行失败: ${error.stack || error.message}`, "ERROR");
    }
  }

  while (true) {
    await waitUntilNextRun();

    const runTime = new Date();
    try {
      await runJobWithNotifications(runTime, "schedule");
    } catch (error) {
      await log(`定时任务执行失败: ${error.stack || error.message}`, "ERROR");
    }
  }
}

async function main() {
  await loadEnvFile();
  await initLogger();
  const args = new Set(process.argv.slice(2));

  if (args.has("--once")) {
    await runJobWithNotifications(new Date(), "once");
    return;
  }

  await runScheduler({ runImmediately: args.has("--run-now") });
}

main().catch((error) => {
  console.error(`[${new Date().toISOString()}] [ERROR] 程序退出: ${error.stack || error.message}`);
  process.exitCode = 1;
});
