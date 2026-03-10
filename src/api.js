import { fetchWithProxy } from "./http.js";
import { sleep } from "./time.js";

const API_URL = "https://www.sjgzf.cn/api/api/PStruct/QueryPRoomLst";
const DEFAULT_PAGE_SIZE = 50;
const RETRY_DELAYS_MS = [1000, 3000, 5000];
const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

function buildRequestBody(page, rows) {
  const payload = new URLSearchParams();
  payload.set("QueryJson[Type]", "5");
  payload.set("QueryJson[KeyWord]", "");
  payload.set("QueryJson[AreaId]", "");
  payload.set("QueryJson[PropertyId]", "");
  payload.set("QueryJson[RoomTypeName]", "");
  payload.set("QueryJson[Rental]", "");
  payload.set("Page", String(page));
  payload.set("Rows", String(rows));
  return payload;
}

function sanitizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeRoom(row) {
  return {
    id: sanitizeText(row.Id).toUpperCase(),
    pStructId: sanitizeText(row.PStructId).toUpperCase(),
    propertyPStructId: sanitizeText(row.PropertyPStructId).toUpperCase(),
    propertyName: sanitizeText(row.PropertyName),
    roomName: sanitizeText(row.Name),
    monthlyRent: Number(row.MonthlyRent ?? 0),
    mainPic: sanitizeText(row.MainPic).replaceAll("\\", "/"),
    roomTypeName: sanitizeText(row.RoomTypeName),
    allName: sanitizeText(row.AllName),
    acreage: Number(row.Acreage ?? 0),
    regionName: sanitizeText(row.RegionName),
    floorName: sanitizeText(row.FloorName),
    natureName: sanitizeText(row.natureName),
    peocount: Number(row.peocount ?? 0),
    begdate: sanitizeText(row.begdate),
    enddate: sanitizeText(row.enddate)
  };
}

function isRetryableError(error) {
  const status = Number(error?.status ?? 0);
  return !status || RETRYABLE_STATUS_CODES.has(status);
}

async function requestPage(page, rows = DEFAULT_PAGE_SIZE, onRetry = () => {}) {
  let lastError = null;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      const response = await fetchWithProxy(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          Accept: "application/json, text/plain, */*"
        },
        body: buildRequestBody(page, rows)
      });

      if (!response.ok) {
        const error = new Error(`请求失败: HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }

      const payload = await response.json();
      if (payload?.StatusCode !== 200 || !payload?.Data) {
        const error = new Error(`接口返回异常: ${JSON.stringify(payload)}`);
        error.status = payload?.StatusCode;
        throw error;
      }

      return payload.Data;
    } catch (error) {
      lastError = error;
      const delayMs = RETRY_DELAYS_MS[attempt];

      if (!delayMs || !isRetryableError(error)) {
        break;
      }

      onRetry({
        page,
        attempt: attempt + 1,
        nextDelayMs: delayMs,
        message: error.message
      });
      await sleep(delayMs);
    }
  }

  throw lastError;
}

function resolveTotalPages(firstPage, requestedRows) {
  const totalFromApi = Number(firstPage.Total ?? 0);
  if (Number.isFinite(totalFromApi) && totalFromApi > 0) {
    return totalFromApi;
  }

  const records = Number(firstPage.Records ?? 0);
  if (Number.isFinite(records) && records > 0) {
    return Math.ceil(records / requestedRows);
  }

  return 1;
}

export async function fetchAllRooms(pageSize = DEFAULT_PAGE_SIZE, options = {}) {
  const { onRetry = () => {} } = options;
  const firstPage = await requestPage(1, pageSize, onRetry);
  const totalPages = resolveTotalPages(firstPage, pageSize);
  const rows = [...(firstPage.Rows ?? [])];

  for (let page = 2; page <= totalPages; page += 1) {
    const data = await requestPage(page, pageSize, onRetry);
    rows.push(...(data.Rows ?? []));
  }

  const normalizedRows = rows
    .map(normalizeRoom)
    .filter((row) => row.id);

  return {
    rows: normalizedRows,
    totalPages,
    records: Number(firstPage.Records ?? normalizedRows.length)
  };
}
