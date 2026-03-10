#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LOG_DIR="$PROJECT_DIR/logs"
NPM_BIN="${NPM_BIN:-$(command -v npm || true)}"
MODE="${1:---print}"
BEGIN_MARKER="# BEGIN house-daily-watch"
END_MARKER="# END house-daily-watch"

if [[ -z "$NPM_BIN" ]]; then
  echo "未找到 npm，请先安装 Node.js 并确保 npm 在 PATH 中。"
  exit 1
fi

mkdir -p "$LOG_DIR"

CRON_BLOCK="$(cat <<EOF
$BEGIN_MARKER
0 * * * * cd \"$PROJECT_DIR\" && \"$NPM_BIN\" run once >> \"$LOG_DIR/house-cron.log\" 2>&1
20 9 * * * cd \"$PROJECT_DIR\" && \"$NPM_BIN\" run once >> \"$LOG_DIR/house-cron.log\" 2>&1
40 9 * * * cd \"$PROJECT_DIR\" && \"$NPM_BIN\" run once >> \"$LOG_DIR/house-cron.log\" 2>&1
$END_MARKER
EOF
)"

if [[ "$MODE" == "--print" ]]; then
  echo "$CRON_BLOCK"
  exit 0
fi

if [[ "$MODE" != "--install" ]]; then
  echo "用法: $0 [--print|--install]"
  exit 1
fi

CURRENT_CRONTAB="$(crontab -l 2>/dev/null || true)"
CLEANED_CRONTAB="$(printf '%s\n' "$CURRENT_CRONTAB" | awk -v begin="$BEGIN_MARKER" -v end="$END_MARKER" '
  $0 == begin { in_block=1; next }
  $0 == end { in_block=0; next }
  !in_block { print }
')"

{
  printf '%s\n' "$CLEANED_CRONTAB" | sed '/^[[:space:]]*$/N;/^\n$/D'
  printf '%s\n' "$CRON_BLOCK"
} | crontab -

echo "已写入当前用户 crontab。"
echo "可用以下命令确认："
echo "  crontab -l"
