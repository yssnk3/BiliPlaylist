#!/bin/sh
# ROLLBACK.sh — 恢复 BiliPlaylist.html 到补丁前状态
# 用法: sh ROLLBACK.sh
# 原始备份: BiliPlaylist.orig.html
# 原始 sha256: f006772d45747a1c46cd75ed5b04d2c2ba599cd92961cc0d2e514158e023a1f5
set -e
cd "$(dirname "$0")"

if [ ! -f BiliPlaylist.orig.html ]; then
  echo "ERROR: 未找到 BiliPlaylist.orig.html，无法回滚" >&2
  exit 1
fi

echo "[ROLLBACK] 恢复前 sha256:"
sha256sum BiliPlaylist.html 2>/dev/null || true

cp -f BiliPlaylist.orig.html BiliPlaylist.html

echo "[ROLLBACK] 回滚完成，校验 sha256:"
sha256sum BiliPlaylist.html

EXPECT="f006772d45747a1c46cd75ed5b04d2c2ba599cd92961cc0d2e514158e023a1f5"
ACTUAL=$(sha256sum BiliPlaylist.html | awk '{print $1}')

if [ "$ACTUAL" = "$EXPECT" ]; then
  echo "[ROLLBACK] OK — 已恢复到补丁前原始状态"
else
  echo "[ROLLBACK] WARN — hash 与预期不符，请检查" >&2
  echo "  expect: $EXPECT"
  echo "  actual: $ACTUAL"
  exit 2
fi