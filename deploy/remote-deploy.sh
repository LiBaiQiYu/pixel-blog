#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Pixel Blog — 服务器端部署脚本（由 GitHub Actions 通过 SSH 调用）
#
# 职责：接收 CI 传上来的产物包 → 解压到新 release 目录 → 切换 current →
#       用 docker compose 重启容器 → 健康检查失败则自动回滚上一个版本。
#
# 用法（通常由 CI 调用，也可以手动执行）：
#   ./remote-deploy.sh /tmp/pixel-blog-20261124.tar.gz
#
# 环境变量（可选）：
#   APP_DIR        默认 /opt/pixel-blog
#   PORT           健康检查端口，默认 3000
#   KEEP_RELEASES  保留的历史版本数，默认 5
# ---------------------------------------------------------------------------
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/pixel-blog}"
PORT="${PORT:-3000}"
KEEP_RELEASES="${KEEP_RELEASES:-5}"
ARCHIVE="${1:-}"

RELEASES_DIR="$APP_DIR/releases"
CURRENT_LINK="$APP_DIR/current"
COMPOSE_FILE="$APP_DIR/docker-compose.yml"
HEALTH_URL="http://127.0.0.1:${PORT}/"
SERVICE="pixel-blog"

log()  { printf '\n\033[1;36m[deploy]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[  ok  ]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[ warn ]\033[0m %s\n' "$*"; }
die()  { printf '\n\033[1;31m[ fail ]\033[0m %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- 前置检查 --
[ -n "$ARCHIVE" ] || die "缺少产物包参数：./remote-deploy.sh <archive.tar.gz>"
[ -f "$ARCHIVE" ] || die "产物包不存在：$ARCHIVE"
[ -f "$COMPOSE_FILE" ] || die "找不到 $COMPOSE_FILE（先按 deploy/README.md 完成首次初始化）"
[ -f "$APP_DIR/shared/.env" ] || die "找不到 $APP_DIR/shared/.env（首次部署需要配置运行期环境变量）"

command -v docker >/dev/null 2>&1 || die "未安装 docker"
command -v curl >/dev/null 2>&1 || die "未安装 curl（健康检查需要）：apt install -y curl"

# docker compose v2 插件优先，老版本回退到 docker-compose
if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  die "未找到 docker compose"
fi

compose() { "${COMPOSE[@]}" -f "$COMPOSE_FILE" "$@"; }

# ---------------------------------------------------------------- 解包产物 --
STAMP="$(date +%Y%m%d-%H%M%S)"
NEW_RELEASE="$RELEASES_DIR/$STAMP"
mkdir -p "$RELEASES_DIR" "$APP_DIR/shared"

log "解包产物到 $NEW_RELEASE"
mkdir -p "$NEW_RELEASE"
tar -xzf "$ARCHIVE" -C "$NEW_RELEASE"

[ -f "$NEW_RELEASE/server.js" ] || die "产物里没有 server.js，包内容不正确"
[ -d "$NEW_RELEASE/.next" ] || die "产物里没有 .next 目录，包内容不正确"
ok "产物解包完成（$(du -sh "$NEW_RELEASE" | cut -f1)）"

# ------------------------------------------------------------------ 切版本 --
PREVIOUS_RELEASE=""
if [ -L "$CURRENT_LINK" ]; then
  PREVIOUS_RELEASE="$(readlink -f "$CURRENT_LINK")"
elif [ -d "$CURRENT_LINK" ]; then
  warn "current 是真实目录而不是符号链接，先备份为 current.bak"
  mv "$CURRENT_LINK" "$APP_DIR/current.bak.$(date +%s)"
fi

log "切换 current -> $STAMP"
ln -sfn "$NEW_RELEASE" "$CURRENT_LINK"

# ------------------------------------------------------------------ 重启服务 --
# 必须 recreate：Docker 在容器创建时就固化了 bind mount 的解析结果，
# 只 restart 不会重新读取 current 指向的新目录。
log "重建容器"
compose up -d --force-recreate --remove-orphans

# -------------------------------------------------------------- 健康检查 --
log "等待服务就绪（最多 90 秒）"
healthy=0
for i in $(seq 1 45); do
  if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1; then
    healthy=1
    ok "健康检查通过（第 ${i} 次尝试）"
    break
  fi
  sleep 2
done

# -------------------------------------------------------------- 失败回滚 --
if [ "$healthy" -ne 1 ]; then
  warn "健康检查未通过，最近容器日志："
  compose logs --tail 60 "$SERVICE" || true

  if [ -n "$PREVIOUS_RELEASE" ] && [ -d "$PREVIOUS_RELEASE" ]; then
    warn "回滚到上一个版本：$PREVIOUS_RELEASE"
    ln -sfn "$PREVIOUS_RELEASE" "$CURRENT_LINK"
    compose up -d --force-recreate --remove-orphans || true
    sleep 5
    if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1; then
      warn "已回滚，旧版本恢复服务"
    else
      die "回滚后仍然不健康，请登录服务器检查：docker logs pixel-blog"
    fi
  else
    die "首次部署就失败了，没有可回滚的版本，请检查日志"
  fi

  rm -rf "$NEW_RELEASE"
  exit 1
fi

# ------------------------------------------------------------ 清理旧版本 --
log "清理历史版本（保留最近 $KEEP_RELEASES 个）"
cd "$RELEASES_DIR"
# shellcheck disable=SC2012
ls -1dt */ 2>/dev/null | tail -n +"$((KEEP_RELEASES + 1))" | while read -r old; do
  # 不要删掉正在使用的那个
  if [ "$(readlink -f "$CURRENT_LINK")" != "$(readlink -f "$old")" ]; then
    rm -rf -- "$old"
    ok "已删除旧版本 $old"
  fi
done

rm -f "$ARCHIVE" 2>/dev/null || true

ok "部署完成：$(readlink -f "$CURRENT_LINK")"
