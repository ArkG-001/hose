import { fetchWithProxy } from "./http.js";
import { log } from "./logger.js";
import { formatDisplayTime } from "./time.js";

const TELEGRAM_TEXT_LIMIT = 3500;

function readBoolEnv(name, fallback) {
  const raw = process.env[name];
  if (raw == null || raw === "") {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(raw.trim().toLowerCase());
}

function readHeaders() {
  const raw = process.env.NOTIFY_WEBHOOK_HEADERS?.trim();
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    return {};
  }
}

function getTimeoutMs() {
  const timeoutMs = Number(process.env.NOTIFY_TIMEOUT_MS ?? 10000);
  return Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 10000;
}

function getWebhookUrl() {
  return process.env.NOTIFY_WEBHOOK_URL?.trim() ?? "";
}

function getTelegramBotToken() {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
}

function getTelegramChatId() {
  return process.env.TELEGRAM_CHAT_ID?.trim() ?? "";
}

function getTelegramThreadId() {
  return process.env.TELEGRAM_MESSAGE_THREAD_ID?.trim() ?? "";
}

function formatValue(value, fallback = "-") {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function formatRent(value) {
  return Number.isFinite(value) && value > 0 ? `${value} 元/月` : "-";
}

function formatAcreage(value) {
  return Number.isFinite(value) && value > 0 ? `${value} 平方米` : "-";
}

function buildRoomLine(room, index) {
  return [
    `${index + 1}. ${formatValue(room.propertyName, "未知小区")} ${formatValue(room.roomName, "")}`.trimEnd(),
    `   ${formatValue(room.roomTypeName)} | ${formatAcreage(room.acreage)} | ${formatRent(room.monthlyRent)}`,
    `   ${formatValue(room.allName)}`,
    `   报名: ${formatValue(room.begdate)} -> ${formatValue(room.enddate)}`
  ].join("\n");
}

function buildSuccessText({ runTime, totalRooms, newRooms, snapshotPath, reportPath }) {
  return [
    "房源抓取成功",
    `执行时间: ${formatDisplayTime(runTime)}`,
    `房源总数: ${totalRooms}`,
    `新增数量: ${newRooms.length}`,
    `快照路径: ${snapshotPath}`,
    `报告路径: ${reportPath}`
  ].join("\n");
}

function buildFailureText({ runTime, error, phase }) {
  return [
    "房源抓取失败",
    `执行时间: ${formatDisplayTime(runTime)}`,
    `执行阶段: ${phase}`,
    `错误信息: ${error?.stack || error?.message || String(error)}`
  ].join("\n");
}

async function postWebhook(payload) {
  const url = getWebhookUrl();
  if (!url) {
    return false;
  }

  const response = await fetchWithProxy(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...readHeaders()
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(getTimeoutMs())
  });

  if (!response.ok) {
    throw new Error(`通知失败: HTTP ${response.status}`);
  }

  return true;
}

async function sendTelegramMessage(text) {
  const botToken = getTelegramBotToken();
  const chatId = getTelegramChatId();
  if (!botToken || !chatId) {
    return false;
  }

  const payload = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true
  };

  const threadId = getTelegramThreadId();
  if (threadId) {
    const numericThreadId = Number(threadId);
    if (Number.isFinite(numericThreadId) && numericThreadId > 0) {
      payload.message_thread_id = numericThreadId;
    }
  }

  const response = await fetchWithProxy(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(getTimeoutMs())
  });

  if (!response.ok) {
    throw new Error(`Telegram 通知失败: HTTP ${response.status}`);
  }

  const result = await response.json();
  if (!result?.ok) {
    throw new Error(`Telegram 通知失败: ${result?.description || "unknown error"}`);
  }

  return true;
}

async function sendTelegramMessages(messages) {
  let sentCount = 0;

  for (const message of messages) {
    if (!message.trim()) {
      continue;
    }

    await sendTelegramMessage(message);
    sentCount += 1;
  }

  return sentCount;
}

function splitLongText(text, maxLength) {
  const chunks = [];

  for (let offset = 0; offset < text.length; offset += maxLength) {
    chunks.push(text.slice(offset, offset + maxLength));
  }

  return chunks;
}

function chunkTelegramLines(lines, prefixBuilder) {
  const chunks = [];
  let currentLines = [];

  for (const line of lines) {
    const candidateLines = currentLines.length === 0 ? [line] : [...currentLines, "", line];
    const candidatePrefix = prefixBuilder(chunks.length + 1, chunks.length + 1);
    const candidateText = `${candidatePrefix}\n${candidateLines.join("\n")}`;

    if (candidateText.length <= TELEGRAM_TEXT_LIMIT) {
      currentLines = candidateLines;
      continue;
    }

    if (currentLines.length > 0) {
      chunks.push(currentLines);
      currentLines = [line];
      continue;
    }

    const lineChunks = splitLongText(line, TELEGRAM_TEXT_LIMIT - candidatePrefix.length - 1);
    for (const lineChunk of lineChunks) {
      chunks.push([lineChunk]);
    }
    currentLines = [];
  }

  if (currentLines.length > 0) {
    chunks.push(currentLines);
  }

  return chunks.map((chunkLines, index) => `${prefixBuilder(index + 1, chunks.length)}\n${chunkLines.join("\n")}`);
}

function buildSuccessTelegramMessages({ runTime, totalRooms, newRooms, snapshotPath, reportPath }) {
  const summaryMessage = [
    "房源抓取成功",
    `执行时间: ${formatDisplayTime(runTime)}`,
    `房源总数: ${totalRooms}`,
    `新增数量: ${newRooms.length}`
  ].join("\n");

  if (newRooms.length === 0) {
    return [
      [
        summaryMessage,
        "",
        "新增房源列表:",
        "- 本次无新增房源",
        "",
        `快照路径: ${snapshotPath}`,
        `报告路径: ${reportPath}`
      ].join("\n")
    ];
  }

  const roomLines = newRooms.map((room, index) => buildRoomLine(room, index));
  const footerMessage = [`快照路径: ${snapshotPath}`, `报告路径: ${reportPath}`].join("\n");
  const roomMessages = chunkTelegramLines(
    roomLines,
    (chunkIndex, chunkTotal) => `新增房源列表（第 ${chunkIndex}/${chunkTotal} 条）`
  );

  return [summaryMessage, ...roomMessages, footerMessage];
}

async function sendNotification(payload) {
  const telegramSent = await sendTelegramMessage(payload.text);
  if (telegramSent) {
    return "telegram";
  }

  const webhookSent = await postWebhook(payload);
  if (webhookSent) {
    return "webhook";
  }

  return "";
}

export async function notifyJobSuccess({ runTime, totalRooms, newRooms, snapshotPath, reportPath }) {
  if (!readBoolEnv("NOTIFY_ON_SUCCESS", false)) {
    return;
  }

  try {
    const payload = {
      event: "house.job.succeeded",
      runTime: runTime.toISOString(),
      totalRooms,
      newRooms,
      newRoomCount: newRooms.length,
      snapshotPath,
      reportPath,
      text: buildSuccessText({ runTime, totalRooms, newRooms, snapshotPath, reportPath })
    };
    let channel = "";

    const telegramMessages = buildSuccessTelegramMessages({
      runTime,
      totalRooms,
      newRooms,
      snapshotPath,
      reportPath
    });
    const telegramSentCount = await sendTelegramMessages(telegramMessages);
    if (telegramSentCount > 0) {
      channel = `telegram(${telegramSentCount}条)`;
    } else {
      channel = await sendNotification(payload);
    }

    if (channel) {
      await log(`成功通知已发送，渠道 ${channel}`);
    }
  } catch (error) {
    await log(`发送成功通知失败: ${error.message}`, "WARN");
  }
}

export async function notifyJobFailure({ runTime, error, phase }) {
  if (!readBoolEnv("NOTIFY_ON_FAILURE", true)) {
    return;
  }

  try {
    const channel = await sendNotification({
      event: "house.job.failed",
      runTime: runTime.toISOString(),
      phase,
      errorMessage: error?.message || String(error),
      text: buildFailureText({ runTime, error, phase })
    });

    if (channel) {
      await log(`失败通知已发送，渠道 ${channel}`);
    }
  } catch (notifyError) {
    await log(`发送失败通知失败: ${notifyError.message}`, "WARN");
  }
}
