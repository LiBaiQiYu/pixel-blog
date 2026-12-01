# 配置项填在哪里

这个项目有 **两类** 配置，填错地方不会报错、只会静默失效。先理解这条分界线：

| | 什么时候生效 | 填在哪 | 改了怎么生效 |
| --- | --- | --- | --- |
| **构建期**（`NEXT_PUBLIC_*`） | `next build` 时被**内联进 JS 文件** | GitHub Variables | 必须重新构建 |
| **运行期**（QWeather 等） | 进程启动后读 `process.env` | 服务器 `shared/.env` | 重建容器即可 |

> 一句话判断：变量名带 `NEXT_PUBLIC_` 前缀 → GitHub Variables；不带前缀 → 服务器 `.env`。

---

## 一、和风天气密钥 —— 服务器 `shared/.env`（已完成）

**位置**：`/opt/pixel-blog/shared/.env`（权限 600）

```ini
QWEATHER_API_HOST=xxx.qweatherapi.com
QWEATHER_KID=你的KID
QWEATHER_PROJECT_ID=你的项目ID
QWEATHER_DEVELOPER_ID=你的开发者ID
QWEATHER_PRIVATE_KEY_BASE64=私钥的 base64（单行）
QWEATHER_LAT=43.81
QWEATHER_LON=87.60
QWEATHER_CITY=乌鲁木齐
QWEATHER_TIMEZONE=Asia/Shanghai
```

**怎么改**：

```bash
ssh root@39.107.42.194
vi /opt/pixel-blog/shared/.env
cd /opt/pixel-blog && docker compose up -d --force-recreate
```

**当前状态**：✅ 已填好并验证，`/api/weather` 返回 200，数据是真实天气（乌鲁木齐 3°C 霾，北风 3 级）。

**关于私钥** —— 三种写法任选其一，推荐第一个：

| 字段 | 说明 |
| --- | --- |
| `QWEATHER_PRIVATE_KEY_BASE64` | **推荐**。单行，不会被面板/编辑器吞换行。生成：`base64 -w0 ed25519-private.pem` |
| `QWEATHER_PRIVATE_KEY` | 直接贴完整 PEM（含 `-----BEGIN/END-----`），多行需用引号包住 |
| `QWEATHER_PRIVATE_KEY_PATH` | 指向容器内路径。**不推荐**：standalone 产物里路径会漂移 |

---

## 二、前端可见配置 —— GitHub Variables

**位置**：GitHub 仓库 → Settings → Secrets and variables → Actions → **Variables** 标签页

| 变量名 | 值 | 作用 |
| --- | --- | --- |
| `NEXT_PUBLIC_STATS_API_URL` | `https://stats.cwa1e.top` | 浏览量/点赞统计（继续用 CF Worker） |
| `NEXT_PUBLIC_BLOG_IMAGE_BASE_URL` | `https://img.cwa1e.top` | 文章图片和 `posts.json` 索引（继续用 R2） |
| `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` | `pk.eyJ...`（86 字符） | 相册地图。**不填则地图不显示** |

可选项（不填走代码默认值）：

| 变量名 | 默认值 |
| --- | --- |
| `NEXT_PUBLIC_BLOG_INDEX_URL` | `${图片域名}/blog/posts.json` |
| `NEXT_PUBLIC_GALLERY_BASE_URL` | 空（图片走 R2） |
| `NEXT_PUBLIC_WEATHER_API_ENDPOINT` | `/api/weather`（同源，不用改） |

> ⚠️ 这些值是**明文进浏览器**的，所以只能放公开信息。Mapbox token 本身就是 `pk.` 开头的公钥，安全。

---

## 三、GitHub Secrets —— 部署凭据

**位置**：同一页面 → **Secrets** 标签页

| 名称 | 值 |
| --- | --- |
| `SSH_HOST` | `39.107.42.194` |
| `SSH_USER` | `root`（或后续改的 `deploy`） |
| `SSH_PORT` | `22` |
| `SSH_PRIVATE_KEY` | `E:\pri_dev\pixel-blog\.deploy-keys\pixel-blog-deploy` 的**完整内容** |
| `SSH_KNOWN_HOSTS` | 可选，一般不用 |

---

## 四、不需要部署的配置

这些**只在本地开发机上用**，服务器上完全不需要：

| 变量 | 用途 |
| --- | --- |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET` / `R2_PREFIX` | 本地 `/admin` 上传图片和文章到 R2 |
| `FRIENDS_ADMIN_TOKEN` | 本地审核友链申请 |
| `ADMIN_DEV_TOKEN` | 局域网访问 `/admin` 时的口令 |

生产环境 `/admin` 是 404（dev-only 路由），所以这些凭据不用上服务器。

---

## 五、当前实际使用的配置一览

服务器上跑的这份产物，内联进去的值是：

| 配置 | 值 | 来源 |
| --- | --- | --- |
| 图床 / 文章索引 | `https://img.cwa1e.top` | 代码默认值 |
| 统计 API | `https://stats.cwa1e.top` | 代码默认值 |
| Mapbox token | **已内联**（`pk.eyJ` 命中） | 本地 `.env.local` |
| 天气 | 服务端运行期，已生效 | 服务器 `shared/.env` |

也就是说**这份手动构建的产物已经能用全套功能**，因为你本地 `.env.local` 是配好的。真正上线 GitHub Actions 后，需要把上面第二节那三个 Variables 填好，才能得到等价的产物。

---

## 六、速查：改什么 → 去哪改 → 怎么生效

| 你想改 | 去哪 |
| --- | --- |
| 和风天气密钥 | 服务器 `/opt/pixel-blog/shared/.env` → `docker compose up -d --force-recreate` |
| Mapbox token / 统计地址 / 图床地址 | GitHub Variables → 重新构建部署 |
| SSH 部署凭据 | GitHub Secrets |
| 容器端口 / 镜像源 / 内存限制 | 服务器 `/opt/pixel-blog/docker-compose.yml` → `docker compose up -d --force-recreate` |
| 部署脚本逻辑 | 本地 `deploy/remote-deploy.sh` → `git push`（CI 自动同步） |
