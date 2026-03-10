import { formatDisplayTime } from "./time.js";

function escapeMarkdown(value) {
  return String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll("|", "\\|")
    .trim();
}

function buildRoomSection(room, index) {
  return [
    `## ${index + 1}. ${room.propertyName || "未知小区"} ${room.roomName || ""}`.trimEnd(),
    "",
    `- 房源 ID：${room.id || "-"}`,
    `- 小区名称：${room.propertyName || "-"}`,
    `- 房间号：${room.roomName || "-"}`,
    `- 完整地址：${room.allName || "-"}`,
    `- 区域：${room.regionName || "-"}`,
    `- 楼层：${room.floorName || "-"}`,
    `- 房型：${room.roomTypeName || "-"}`,
    `- 面积：${room.acreage ? `${room.acreage} 平方米` : "-"}`,
    `- 月租金：${room.monthlyRent ? `${room.monthlyRent} 元` : "-"}`,
    `- 房源性质：${room.natureName || "-"}`,
    `- 候选人数：${room.peocount ?? 0}`,
    `- 开始时间：${room.begdate || "-"}`,
    `- 结束时间：${room.enddate || "-"}`,
    `- 图片：${room.mainPic || "-"}`,
    `- 附加标识：PStructId=${room.pStructId || "-"}，PropertyPStructId=${room.propertyPStructId || "-"}`,
    `- 备注：${escapeMarkdown(room.memo) || "-"}`,
    ""
  ].join("\n");
}

export function buildReportMarkdown({
  runTime,
  todayTotal,
  comparisonSnapshotDateKey,
  comparisonSnapshotExists,
  newRooms
}) {
  const headerLines = [
    "# 新增房源日报",
    "",
    `- 执行时间：${formatDisplayTime(runTime)}`,
    `- 今日房源总数：${todayTotal}`,
    `- 对比快照：${comparisonSnapshotExists ? `${comparisonSnapshotDateKey}.json` : "不存在"}`,
    `- 新增房源数量：${newRooms.length}`,
    ""
  ];

  if (!comparisonSnapshotExists) {
    headerLines.push("## 说明", "", "本地未找到当前执行时间之前的历史快照，本次仅保存今日完整快照，暂无法判断新增房源。", "");
  } else if (newRooms.length === 0) {
    headerLines.push("## 结果", "", "今天相比最近一份历史快照没有新增房源。", "");
  } else {
    headerLines.push("## 新增房源列表", "");
  }

  const roomSections = comparisonSnapshotExists && newRooms.length > 0
    ? newRooms.map((room, index) => buildRoomSection(room, index))
    : [];

  return `${headerLines.join("\n")}${roomSections.join("\n")}`.trimEnd() + "\n";
}
