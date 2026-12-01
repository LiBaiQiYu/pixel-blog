# Pixel Blog 自建部署（1Panel + Docker Compose + GitHub Actions）

这份文档描述如何把站点从 Cloudflare Workers 迁到自己的服务器，并用 GitHub Actions 实现 `push main` 即自动部署。

构建在 GitHub 云端完成，服务器只负责运行——这样 2 核 2G 的机器不需要承担 `next build` 约 2GB 的内存峰值。

> **当前线上地址**：<https://blog.cwa1e.top>（已签发 Let's Encrypt 证书，2027-02-23 到期，自动续期）

## 架构

```
本地 push main
      │
      ▼
GitHub Actions (ubuntu-latest, 4 核 16G)
  ├─ npm ci
  ├─ BUILD_TARGET=standalone npm run build
  ├─ 组装 .next/standalone + static + public → pixel-blog.tar.gz (~15 MB)
  └─ scp 到服务器 + ssh 执行 remote-deploy.sh
      │
      ▼
服务器 /opt/pixel-blog/
  ├─ releases/20261124-180145/   ← 解包后的产物
  ├─ current -> releases/...      ← 符号链接，切换即"发布"
  ├─ shared/.env                  ← 运行期密钥（和风天气）
  ├─ docker-compose.yml
  └─ remote-deploy.sh
      │
      ▼
Docker 容器 node:22-bookworm-slim，跑 node server.js，监听 127.0.0.1:3000
      │
      ▼
1Panel OpenResty（反向代理 + HTTPS）→ blog.cwa1e.top
```

## 服务器资源占用（实测）

| 项目 | 数值 |
| --- | --- |
| 容器运行内存 | 约 100–140 MB |
| 部署产物 | 14.5 MB（tar.gz）/ 52 MB（解包） |
| `next build` 峰值 | 约 2 GB（**必须在 CI 做，不要在服务器上构建**） |

---

## 一、⚠️ ICP 备案问题（重要）

**现状**：服务器在阿里云（`39.107.42.194`），域名 `cwa1e.top` **未做 ICP 备案**。

后果：

| 端口 | 行为 | 结论 |
| --- | --- | --- |
| **443 (HTTPS)** | 正常返回页 | ✅ 可用 |
| **80 (HTTP)** | 阿里云返回 403 `Non-compliance ICP Filing` | ❌ 被拦 |

实测证据：

```
http://blog.cwa1e.top/   -> 403  (阿里云 ICP 拦截页)
https://blog.cwa1e.top/  -> 200  (正常)
Host=test.example.com    -> 200  (说明是按域名拦，不是封端口)
```

这带来的实际影响：**用户在浏览器地址栏输入 `blog.cwa1e.top` 时，浏览器会先尝试 HTTP，然后看到阿里云的备案拦截页**，而不是跳转到 HTTPS。

### 三个可选方案

| 方案 | 做法 | 代价 |
| --- | --- | --- |
| **A. 备案**（最正统） | 在阿里云提交 ICP 备案，域名解析需指向该服务器 | 1–3 周，需实名资料 |
| **B. Cloudflare 代理**（最快） | Cloudflare 把 `blog.cwa1e.top` 改成橙色云朵；用户访问 CF 边缘，CF 回源走 443 | 国内用户访问 CF 免费节点较慢 |
| **C. 保持现状** | 只通过 HTTPS 链接传播，不做 HTTP→HTTPS 跳转 | 用户手动输域名会看到拦截页 |

**方案 B 的具体操作**（如果你想立刻解决）：

1. Cloudflare → DNS → `blog` 记录 → 点橙色云朵切换成 **Proxied**
2. SSL/TLS → Overview → 模式选 **Full (strict)**（因为源站有有效的 LE 证书）
3. Rules → 开启 **Always Use HTTPS**
4. 这样用户 HTTP 请求在 CF 边缘就被重定向，不会触达阿里云的 ICP 拦截

> 注意：走 CF 代理后，`39.107.42.194` 安全组里的 443 仍需放行（CF 回源要用）。另外 ACME 证书续期会走 80 端口的 webroot 验证，如果 80 被拦，续期可能失败，届时要改用 DNS 验证方式续期。

---

## 二、服务器初始化（已完成，供重装时参考）

### 1. 目录结构

```bash
sudo mkdir -p /opt/pixel-blog/{releases,shared}
sudo chmod 750 /opt/pixel-blog/shared
scp deploy/docker-compose.yml root@<server>:/opt/pixel-blog/
scp deploy/remote-deploy.sh   root@<server>:/opt/pixel-blog/
ssh root@<server> 'chmod +x /opt/pixel-blog/remote-deploy.sh'
```

### 2. 运行期环境变量

```bash
ssh root@<server>
vi /opt/pixel-blog/shared/.env
chmod 600 /opt/pixel-blog/shared/.env
```

模板见 `deploy/.env.production.example`。内容只有和风天气密钥：

```ini
QWEATHER_API_HOST=xxx.qweatherapi.com
QWEATHER_KID=xxx
QWEATHER_PROJECT_ID=xxx
QWEATHER_DEVELOPER_ID=QXXXXXXX
QWEATHER_PRIVATE_KEY_BASE64=<base64 -w0 ed25519-private.pem 的输出>
QWEATHER_LAT=43.81
QWEATHER_LON=87.60
QWEATHER_CITY=乌鲁木齐
QWEATHER_TIMEZONE=Asia/Shanghai
```

> **重要**：`NEXT_PUBLIC_*` 是**构建期内联**的，写进这个文件不会生效。要改它们必须改 GitHub 仓库的 Variables 然后重新构建。

改完要重建容器：

```bash
cd /opt/pixel-blog && docker compose up -d --force-recreate
```

### 3. Swap（本机内存只有 896 MB，必须加）

```bash
dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

### 4. 反向代理与证书（已配置）

1Panel 应用商店安装 **OpenResty**，然后手写站点配置：

```bash
/opt/1panel/apps/openresty/openresty/conf/conf.d/10-pixel-blog.conf
```

配置要点：

- 80 端口：保留 `/.well-known/acme-challenge/`，其余 `return 301 https://$host$request_uri`
- 443 端口：`listen 443 ssl http2`（OpenResty 1.21 不支持 `http2 on;` 新语法）
- 证书路径：`/www/ssl/blog.cwa1e.top/{fullchain,privkey}.pem`
- 反代目标：`http://127.0.0.1:3000`
- 开 gzip，转发 `X-Forwarded-Proto` / `X-Real-IP`

证书用 acme.sh 签发（webroot 模式）：

```bash
# 安装（GitHub 直连不通时用 jsdelivr）
curl -sSfL -o /root/.acme.sh/acme.sh \
  'https://cdn.jsdelivr.net/gh/acmesh-official/acme.sh@master/acme.sh'
chmod +x /root/.acme.sh/acme.sh

# 签发
/root/.acme.sh/acme.sh --set-default-ca --server letsencrypt
/root/.acme.sh/acme.sh --issue -d blog.cwa1e.top \
  -w /opt/1panel/apps/openresty/openresty/root --keylength ec-256

# 安装 + 续期后自动 reload
/root/.acme.sh/acme.sh --install-cert -d blog.cwa1e.top --ecc \
  --key-file       /opt/1panel/apps/openresty/openresty/www/ssl/blog.cwa1e.top/privkey.pem \
  --fullchain-file /opt/1panel/apps/openresty/openresty/www/ssl/blog.cwa1e.top/fullchain.pem \
  --reloadcmd      "docker exec 1Panel-openresty-Xy7A openresty -s reload"
```

### 5. 防火墙

```bash
firewall-cmd --permanent --add-port={80,443}/tcp
firewall-cmd --reload
```

阿里云**安全组**也要放行 80、443（这是两层，都要开）。

---

## 三、GitHub 配置

### Secrets（Settings → Secrets and variables → Actions → Secrets）

| 名称 | 值 |
| --- | --- |
| `SSH_HOST` | `39.107.42.194` |
| `SSH_USER` | `root` |
| `SSH_PRIVATE_KEY` | 部署私钥完整内容 |
| `SSH_PORT` | 可选，默认 22 |
| `SSH_KNOWN_HOSTS` | 可选，`ssh-keyscan <host>` 的输出 |

### Variables（同一页面的 Variables 标签）

构建期内联到前端产物，必须配置：

| 名称 | 示例 |
| --- | --- |
| `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` | `pk.eyJ...`（不填地图不显示） |
| `NEXT_PUBLIC_STATS_API_URL` | `https://stats.cwa1e.top` |
| `NEXT_PUBLIC_BLOG_IMAGE_BASE_URL` | `https://img.cwa1e.top` |

可选项：`NEXT_PUBLIC_BLOG_INDEX_URL`、`NEXT_PUBLIC_GALLERY_BASE_URL`、`NEXT_PUBLIC_WEATHER_API_ENDPOINT`。

> 统计服务和图床继续留在 Cloudflare 最省事——Worker 的 CORS 是 `Access-Control-Allow-Origin: *`，从任何域名访问都没问题。

---

## 四、首次部署

```bash
git add deploy/ .github/ .gitattributes next.config.mjs
git commit -m "ci: 增加 VPS 自动部署"
git push origin main
```

Actions → Deploy to VPS，观察每一步：

1. `Build (standalone)` — 约 1–2 分钟
2. `Upload artifact and deploy script` — 传约 15 MB
3. `Run remote deploy` — 服务器解包、切软链、重启容器、健康检查

成功后访问 <https://blog.cwa1e.top> 验证。

---

## 五、日常运维

### 查看日志

```bash
docker logs -f pixel-blog --tail 100
```

### 版本历史与回滚

```bash
ls -lt /opt/pixel-blog/releases/
readlink -f /opt/pixel-blog/current

# 手动回滚
ln -sfn /opt/pixel-blog/releases/20261124-180145 /opt/pixel-blog/current
cd /opt/pixel-blog && docker compose up -d --force-recreate
```

脚本保留最近 5 个版本，自动清理更早的。

### 更新

`git push main` 即可，Actions 自动重建部署。

---

## 六、常见问题

**容器起来了但 3000 端口不通**
检查 compose 里的 `HOSTNAME: 0.0.0.0`。不设置时 Docker 会把 `HOSTNAME` 设为容器 ID，Next standalone server 会尝试绑定到不存在的主机名上。

**切换版本后访问的还是旧内容**
`current` 是符号链接，Docker 在**容器创建时**解析 bind mount，`docker restart` 不会重新解析。必须 `docker compose up -d --force-recreate`。

**`unknown directive "http2"`**
OpenResty 1.21 用的是老语法：`listen 443 ssl http2;`，不能写 `http2 on;`（那是 nginx 1.25+ 的写法）。

**`sharp` 加载失败 / `exec format error`**
镜像必须用 `node:22-bookworm-slim`（glibc）。换成 alpine（musl）会导致原生二进制加载失败。

**构建产物里没有 static/css**
Next 的 standalone 输出**不含** `.next/static` 和 `public/`，必须在 CI 里手动复制进去。

**HTTP 访问显示阿里云备案拦截页**
见本文第一节。443 正常，80 被 ICP 拦截，需要备案或改用 Cloudflare 代理。

**acme.sh 装不上（raw.githubusercontent.com 不通）**
用 jsdelivr 镜像下载单文件：
`https://cdn.jsdelivr.net/gh/acmesh-official/acme.sh@master/acme.sh`

---

## 七、文件清单

| 文件 | 作用 |
| --- | --- |
| `next.config.mjs` | `BUILD_TARGET=standalone` 时启用 `output: 'standalone'`；不影响 Cloudflare 构建 |
| `deploy/docker-compose.yml` | 服务器端容器定义 |
| `deploy/remote-deploy.sh` | 服务器端部署脚本（解包/切换/重启/健康检查/回滚） |
| `deploy/bootstrap-server.sh` | 首次初始化目录和 `.env` 模板 |
| `deploy/.env.production.example` | 运行期环境变量模板 |
| `deploy/ENV-GUIDE.md` | 配置项填在哪（构建期 vs 运行期） |
| `.github/workflows/deploy-vps.yml` | GitHub Actions 流水线 |
| `.gitattributes` | 保证 `.sh` 以 LF 换行 |
