# AndroidLiquidGlass → WebGL2 移植架构与逐模块工作清单

## 1. 平台能力对照表

| Android / Compose 原生机制 | 职责 | WebGL2 对应实现 | 移植注意事项 |
|---|---|---|---|
| `Modifier.layerBackdrop` + `GraphicsLayer` | 捕获下层内容作为离屏纹理 | Offscreen FBO (`WebGLFramebuffer` + `RGBA8` `WebGLTexture`) | DOM 元素无法直接被 WebGL 采样；背景及被折射的 UI 内容需绘制进 Canvas/WebGL FBO |
| `CombinedBackdrop` + `exportedBackdrop` | 多层嵌套折射（如滑块拇指折射卡片+轨道） | 分层渲染图（`sceneFBO` → `layer1FBO` → 屏幕），必要时配独立 `accentFBO` | 严格禁止读写同一 FBO，避免 WebGL 反馈环黑屏 |
| `InverseLayerScope` | 元件缩放/旋转时背景纹丝不动 | 片段着色器中对 `fragPx` 求逆变换算局部 SDF，折射位移经正向线性部回屏幕空间采样 | `dFdx/dFdy` 归一化 `sdPx`，保证缩小时高光和抗锯齿不失真 |
| `BlurEffect(radius, Clamp)` | 背景高斯模糊 | 分桶缓存的 2-Pass 分离式高斯模糊 FBO（双线性合并采样 + 大半径自动降采样） | 切忌仅对 2 档金字塔线性混合，否则会出现重影 |
| `ColorMatrixColorFilter` (`vibrancy`) | 提升玻璃透出色彩饱和度与亮度/对比度 | 玻璃片段着色器内联 Rec.709 仿射矩阵（`0.213, 0.715, 0.072`） | `ColorControls` 与模糊近似可交换，内联可让不同色彩参数的元件共用模糊 FBO |
| AGSL `RuntimeShader` (`Lens`) | 圆角 SDF 凸透镜折射 + 7 波段光谱色散 | GLSL ES 3.00 统一玻璃着色器 | 加 `safeNormalize` / `nonZeroSign` 避免 D3D11 NaN 黑点 |
| `HighlightModifier` + `BlurMaskFilter` | 内裁羽化描边 + 对角/环境/均匀高光 | 着色器内解析 1D `erf` 卷积描边遮罩 + `Plus`/`SrcOver` 混合 | 省去每元件一张离屏高光纹理，高 DPI 下更锐利 |
| `ShadowModifier` (`BlendMode.Clear`) | 不污染玻璃内部的外部投影 | Evan Wallace 解析高斯圆角阴影 × `(1.0 - insideMask)` | 绘制 Quad 必须按 `shadowRadius * 2.5 + offset` 外扩 |
| `InnerShadowModifier` (`TileMode.Decal`) | 玻璃按压顶部凹陷内阴影 | 解析 `boxBlur(p) * (1.0 - boxBlur(p - offset)) * insideMask` | 零额外 FBO，实时响应 `pressProgress` 动画 |
| `onDrawSurface` (`BlendMode.Hue`) | 有色透明按钮不发灰 | GLSL W3C `blendHue(dst, tint)` + `mix(..., alpha)` | 保持 sRGB 空间运算以还原原生通透度 |
| `InteractiveHighlight` | 按压泛白与跟随手指的径向加色光斑 | 着色器内 `uPressProgress` + `uPressPos` 叠加 | 手指坐标需映射到元件未缩放局部像素空间 |
| `DampedDragAnimation` | 阻尼弹簧 + 速度驱动果冻拉伸 | JS 固定时间步/亚步阻尼谐振子弹簧求解器 | `dt` 钳制至 `<= 32ms` 防切标签页后弹簧爆炸 |
| `AdaptiveLuminance` (`5×5` 缩略图读像素) | 感知底层背景明暗自动调节玻璃质感与字色 | 渲染裁剪区域到 `5×5` FBO 后每 N 帧 `gl.readPixels` 100 字节并低通滤波 | 可配合 `PIXEL_PACK_BUFFER` 异步读回消除 GPU 管线停顿 |
| `UISensor`（加速度计重力角） | 倾斜手机转动高光角度 | 桌面端映射鼠标视差倾斜，移动端接入 `DeviceOrientationEvent` | 角度变化需做低通平滑（原版 `alpha = 0.5`） |
| `SdfShader` (`clock_sdf.webp`) | 任意字形/图标贴图 SDF 液态玻璃 | 独立贴图 SDF 片段着色器，支持双侧斜面高光 | 贴图关闭 `PREMULTIPLY_ALPHA`，保留精确 `R/G/B/A` 几何编码 |

---

## 2. DOM 文本与 WebGL 玻璃的两种融合策略

在 Web 前端中，**WebGL 无法直接捕获任意 HTML DOM 像素**（受浏览器安全策略限制）。根据业务场景选择策略：

1. **全 Canvas/WebGL 渲染 + 透明交互 DOM（最推荐，100% 还原嵌套折射）**：
   - 背景、底层 UI 卡片、滑块轨道、Tab 图标与标签都绘制到高 DPI 离屏 2D Canvas（仅脏时重绘）并上传为 WebGL 纹理，使其**能被任意上层玻璃实时折射与色散**。
   - 顶层文本/可访问性按钮叠放透明或精准同步变换的 HTML 覆盖层（或直接渲染进 Canvas），兼顾 60–120fps 光学真实感与键盘/鼠标交互体验。
2. **HTML 内容置于玻璃之上、底层为 WebGL 场景（适合网页 Hero / 悬浮导航栏 / 仪表盘）**：
   - 底层用全屏 WebGL Canvas 渲染壁纸、视频、3D 场景或 Canvas 图表，并用 `getBoundingClientRect()` 实时同步页面中带 `data-liquid-glass` 属性的 DOM 卡片位置/圆角给 WebGL 绘制折射玻璃底板，DOM 只负责渲染玻璃内部的 crisp 文本与按钮。
   - 局限：玻璃无法折射**其他 DOM 元素**，只能折射 WebGL 背景层内的内容。

---

## 3. 性能预算建议（60–120fps）

- **单帧全屏背景模糊**：每帧只对当前可见且用到的唯一 `blurRadius` 执行 2-Pass 分离高斯模糊，常规界面仅 2–3 个档位，总耗时 `< 0.5 ms`。
- **局部 Quad 裁剪**：每个玻璃元件仅绘制自身扩展包围盒，不做全屏 Pass，显著降低移动端 Fill-Rate 压力。
- **脏标记按需上传 2D Canvas**：静态壁纸与图标层仅在切换场景或 `resize` 时上传一次；动态轨道（滑块/开关）仅在动画活跃期上传。
- **按需色散分支**：`uChromaticAberration <= 0.001` 时退化为 1 次纹理采样（节省 6 次采样）。
