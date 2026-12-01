#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Pixel Blog — 服务器首次初始化（只需手动执行一次）
#
# 做的事：
#   1. 建立 /opt/pixel-blog 目录骨架
#   2. 写入 docker-compose.yml
#   3. 生成 shared/.env 模板（权限 600）
#
# 用法：
#   scp deploy/bootstrap-server.sh root@<server>:/tmp/
#   ssh root@<server> 'bash /tmp/bootstrap-server.sh'
# ---------------------------------------------------------------------------
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/pixel-blog}"

log() { printf '\n\033[1;36m[bootstrap]\033[0m %s\n' "$*"; }
ok()  { printf '\033[1;32m[   ok   ]\033[0m %s\n' "$*"; }

log "创建目录结构：$APP_DIR"
mkdir -p "$APP_DIR/releases" "$APP_DIR/shared"
chmod 750 "$APP_DIR/shared"

if [ ! -f "$APP_DIR/docker-compose.yml" ]; then
  log "docker-compose.yml 需要从仓库 deploy/ 目录复制过来"
  log "（本脚本不内嵌它，避免两处维护；先 scp deploy/docker-compose.yml $APP_DIR/）"
else
  ok "docker-compose.yml 已存在"
fi

if [ ! -f "$APP_DIR/shared/.env" ]; then
  log "创建 shared/.env 模板"
  cat >"$APP_DIR/shared/.env" <<'ENVFILE'
# Pixel Blog 运行期环境变量（由 bootstrap-server.sh 生成，请填写真实值）
# 注意：NEXT_PUBLIC_* 在构建时已内联，这里填了也不生效，需要改 GitHub Variables 重新构建。

# 和风天气（/api/weather 依赖；不填则该接口返回 503，天气卡片回落到内置快照）
QWEATHER_API_HOST=
QWEATHER_KID=
QWEATHER_PROJECT_ID=
QWEATHER_DEVELOPER_ID=
# 私钥建议用单行 base64 避免换行被吞：base64 -w0 ed25519-private.pem
QWEATHER_PRIVATE_KEY_BASE64=
QWEATHER_LAT=43.81
QWEATHER_LON=87.60
QWEATHER_CITY=乌鲁木齐
QWEATHER_TIMEZONE=Asia/Shanghai
ENVFILE
  chmod 600 "$APP_DIR/shared/.env"
  ok "已生成 $APP_DIR/shared/.env（权限 600）"
else
  ok "shared/.env 已存在，保持不变"
fi

log "目录检查"
ls -la "$APP_DIR"

cat <<EOF

下一步：
  1. 编辑 $APP_DIR/shared/.env 填入和风天气密钥
  2. 在 1Panel 创建「反向代理」网站，代理到 http://127.0.0.1:3000
  3. 配置 GitHub Secrets 后 push 代码触发首次部署

EOF
