---
name: webgl-liquid-glass
description: >-
  使用 WebGL2 / GLSL 实现、移植或调优高还原度的"液态玻璃（Liquid Glass）"光学与交互效果时使用（源于 AndroidLiquidGlass / Kyant Backdrop 方案）。
  触发词：液态玻璃、Liquid Glass、WebGL 玻璃、折射、色散、chromatic aberration、backdrop blur、毛玻璃、磨砂玻璃、SDF 折射、高光描边、iOS 26 玻璃、Apple 液态玻璃、AGSL 移植 WebGL、RenderEffect 移植。
  也用于排查这些症状：玻璃像普通模糊不够通透、边缘折射方向反了（向内塌陷而非凸透镜包裹）、圆角与直边交界处出现折射折痕、直边也出现难看的彩虹色散、透明玻璃内部发灰发脏（阴影透底）、缩放或旋转玻璃时背景跟着一起拉伸、圆心或拐角出现黑色 NaN 噪点、嵌套玻璃控件（滑块/开关/Tab 指示胶囊）无法折射底层文字与轨道、玻璃高光太死板不像玻璃。
  不适用于：3D 网格光线追踪玻璃（Three.js MeshPhysicalMaterial 透明物体）、纯 CSS backdrop-filter 静态磨砂卡片。
---

# WebGL2 液态玻璃（Liquid Glass）移植与实现

这套方案的核心不是“高斯模糊 + 半透明白底”，而是**用精确解析圆角矩形 SDF 驱动一个凸透镜倒角折射场 + 象限调制七波段光谱色散 + 1.5× 平滑梯度对角加色高光 + 挖空内区阴影**，再通过**分层离屏 FBO 图（Layer Graph）**让嵌套玻璃控件实时折射下层组件，配合**逆变换采样**和**阻尼弹簧果冻形变**获得物理级“液态”观感。

## 一句话原理

```
背景源 (Scene / Layer-1 FBO)
  │
  ├─→ [Pass 1] 色彩矩阵 (Vibrancy/ColorControls) ─→ 分离式高斯模糊 (H + V FBO)
  │                                                         │
  └─→ [Pass 2] 统一玻璃着色器 (UI 坐标系 + 逆变换到局部 SDF) ◄─┘
                 ├─ 1. 外阴影: 解析高斯圆角阴影 × (1 - insideMask)   [只画玻璃外]
                 ├─ 2. 折射场: sdRoundedRect → circleMap(1 - (-sd)/H) × (-A)
                 │             gradRadius = min(1.5*r, min(halfW, halfH))
                 │             grad = normalize(gradSDF + depth * normalize(p))
                 ├─ 3. 色散:   7 波段能量守恒光谱 × (x·y / halfW·halfH) [仅四角出彩虹]
                 ├─ 4. 表面着色: W3C Hue 混合 + 半透明 Tint / Surface 叠加
                 ├─ 5. 交互光晕: 按压扩散径向 Add 光斑 (InteractiveHighlight)
                 ├─ 6. 边缘高光: 内裁高斯羽化描边 × pow(|dot(grad, dir)|, falloff) [Plus/Ambient]
                 └─ 7. 内阴影: 偏移解析圆角新月 × insideMask
```

## 五个核心不变量（先锁死这五条，其余都是调参）

1. **折射位移必须为负（向内采样 = 凸透镜包裹）**：`d = circleMap(...) * (-refractionAmount)`，`sampleCoord = coord + d * grad`。`grad` 指向外侧，乘以负值后边缘像素向中心回采，视觉上把内部/邻近画面向外拉弯成厚玻璃半月板；符号写反会变成凹陷黑边。
2. **梯度圆角必须放大 1.5 倍（消除 C1 折痕）**：裁剪用真实 `radius`，但算折射法线与高光法线必须用 `gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y))`。标准圆角矩形在直边与圆弧切点存在曲率突变，放大梯度半径是廉价模拟 Apple 连续超椭圆（G2 Squircle）平滑光学过渡的关键。
3. **色散只出现在四角，且必须 7 波段能量守恒**：色散强度乘以象限双曲因子 `(x * y) / (halfW * halfH)`，让中轴线为 0、四角峰值且相邻象限反号；用红/橙/黄/绿/青/蓝/紫 7 次采样（R/G/B/A 权重和严格等于 `1.0`），避免 3-tap RGB 偏移带来的色偏和直边彩边。
4. **背景采样必须经过逆变换（世界静止、玻璃滑动）**：像素屏幕坐标经元件平移/旋转/缩放的**逆矩阵**转入局部空间算 SDF，位移向量再经正变换线性部分回到屏幕空间采背景。否则元件按压弹性缩放、旋转或果冻拉伸时，玻璃里的背景会跟着畸变穿帮。
5. **外阴影必须挖空玻璃内部**：透明玻璃背后的投影若不挖空（原版用 `BlendMode.Clear`），阴影会透过玻璃把内部染灰变脏。WebGL 解析阴影直接乘以 `(1.0 - insideMask)` 零成本挖空。

## 六步实现（WebGL2 / GLSL ES 3.00）

完整可直接复制的着色器见 [references/shaders.md](./references/shaders.md)，Android 到 WebGL2 的架构与 API 映射见 [references/porting-checklist.md](./references/porting-checklist.md)。

### 1. 统一坐标系与数值安全护栏

在 Fragment Shader 入口将 WebGL 左下角坐标转为与 UI 一致的左上角物理像素坐标，避免所有 Y 轴、四角半径、阴影偏移和光照角度符号错乱：

```glsl
vec2 fragPx = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
// 仅在采样纹理时翻转 Y：
vec2 pxToUV(vec2 px) { return clamp(vec2(px.x / uResolution.x, 1.0 - px.y / uResolution.y), 0.001, 0.999); }
```

**Windows ANGLE / D3D11 必须加安全护栏**：AGSL 的 `normalize(vec2(0.0))` 和 `sign(0.0)` 在 WebGL2 中极易在元件中心或圆角边界产生 `NaN` 黑点，必须替换为：

```glsl
vec2 safeNormalize(vec2 v) { float l = length(v); return l > 1e-5 ? v / l : vec2(0.0); }
vec2 nonZeroSign(vec2 v)   { return vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0); }
```

### 2. 背景捕获与按需分离式高斯模糊

- **Scene FBO**：先将底图/壁纸/2D Canvas UI 绘制到全分辨率（`CSS × DPR`）的 `RGBA8` FBO（`CLAMP_TO_EDGE` + `LINEAR`）。
- **Blur Pool**：不要对不同模糊半径只做一张金字塔线性插值（`mix(sharp, blur4, 0.5)` 会出现锐边叠糊边的“双影鬼影”）。按帧内活跃的唯一 `blurRadius` 分桶缓存，执行标准 2-Pass 分离式高斯模糊（利用硬件双线性插值把每对相邻纹素合并为 1 次采样）：
  - `sigma <= 6 px`：全分辨率 H + V；
  - `sigma > 6 px`：半分辨率（`> 16 px` 四分之一分辨率）双线性降采样后跑 H + V，单次成本 `< 0.2 ms`。
- **色彩增强顺序**：原版顺序为 `ColorControls(Vibrancy) → Blur → Lens`。因为 `ColorMatrix` 是仿射线性变换，若共用同一个模糊 FBO，可在玻璃着色器采完模糊背景后立即执行完全一致的 Rec.709 矩阵（权重 `0.213, 0.715, 0.072`，`vibrancy` 等价于 `saturation = 1.5`）。

### 3. 解析圆角 SDF + `circleMap` 凸透镜折射 + 7 波段色散

```glsl
float circleMap(float x) { return 1.0 - sqrt(max(0.0, 1.0 - x * x)); }

// 仅在距离边界 refractionHeight 内产生折射
if (-sd < uRefractionHeight && uRefractionHeight > 0.0 && uRefractionAmount > 0.0) {
    float sdClamped = min(sd, 0.0);
    float d = circleMap(clamp(1.0 - (-sdClamped) / uRefractionHeight, 0.0, 1.0)) * (-uRefractionAmount);
    float gradR = min(radius * 1.5, min(halfSize.x, halfSize.y));
    vec2 grad = safeNormalize(gradSdRoundedRect(centeredCoord, halfSize, gradR)
                            + uDepthEffect * safeNormalize(centeredCoord));
    vec2 localDisp = d * grad;
    // 将局部折射位移变换回屏幕像素空间（兼容旋转与缩放）
    vec2 worldDisp = rotate2D(localDisp * uScale, uRotation) / uBackdropScale;
    // 若 chromaticAberration > 0，按 (x*y)/(halfW*halfH) 展开 7 波段光谱采样
}
```

### 4. 有色玻璃 Tint（W3C Hue + Alpha 双层）

彩色液态按钮（如 `#0088FF`、`#FF8D28`）绝不能只叠一层半透明纯色，否则异色背景（如蓝天底下的橙按钮）会发灰变脏。必须先用 W3C `BlendMode.Hue` 统一背景色相、保留背景亮度与饱和度，再叠加 `alpha = 0.75` 的纯色层：

```glsl
if (uTintColor.a > 0.0) {
    rgb = blendHue(rgb, uTintColor.rgb);
    rgb = mix(rgb, uTintColor.rgb, uTintColor.a); // 按钮默认 0.75
}
```

### 5. 解析高光（Default / Ambient / Plain）与双阴影

- **缩放无关抗锯齿距离**：`float sdPx = sd / max(length(vec2(dFdx(sd), dFdy(sd))), 1e-4);` —— 无论元件缩放或旋转多少，边缘始终是 1 物理像素抗锯齿，描边宽度恒定。
- **内裁高斯描边遮罩**：用 1D 高斯卷积 `erf` 解析还原 Skia `Stroke(ceil(w)*2) + BlurMaskFilter(w/2) + Clip(inside)`：
  - `Default`：`pow(abs(dot(grad, vec2(cos(angle), sin(angle)))), falloff)`，**加色混合（Plus）**，天然形成对角双高光；
  - `Ambient`：`t = step(0.0, dot(grad, lightDir))`，暗边 + 亮边双极对比，普通 `SrcOver` 混合（适合白底上的白色开关/滑块拇指）；
  - `Plain`：四周均匀加色细边。
- **外阴影 + 内阴影**：使用 Evan Wallace 解析高斯圆角矩形阴影 `roundedBoxShadow`，外阴影乘 `(1.0 - insideMask)` 挖空内部，内阴影用 `boxBlur(p) * (1.0 - boxBlur(p - offset)) * insideMask` 生成顶部柔和凹陷新月。

### 6. 分层离屏嵌套折射与交互物理

- **嵌套玻璃（Layer Graph）**：
  - Layer-1 控件（控制面板卡片、底部 Tab 栏、滑块/开关轨道）先渲染进 `layer1FBO`，并将上面的矢量图标/文字/轨道（2D Canvas 纹理，开启 `UNPACK_PREMULTIPLY_ALPHA_WEBGL` + `ONE, ONE_MINUS_SRC_ALPHA`）合成到 `layer1FBO`。
  - Layer-2 悬浮玻璃（滑块拇指、开关拇指、Tab 选中胶囊、放大镜）以 `layer1FBO` 作为背景输入再跑一次折射管线！
  - **Tab 变色折射技巧**：为 BottomTabs 准备一张包含“高亮蓝色 + 1.2× 放大图标文字”的 `tabsAccentFBO` 给悬浮胶囊采样，拖动时胶囊内文字会平滑变蓝并伴随色散弯曲。
- **果冻形变与按压弹簧**：在 JS 帧循环中运行显式阻尼弹簧（`DampedDragAnimation`），拖拽速度驱动体积守恒拉伸：
  `scaleX = baseScaleX / (1 - clamp(v * 0.75, -0.2, 0.2))`，`scaleY = baseScaleY * (1 - clamp(v * 0.25, -0.2, 0.2))`。

## 参数起点（直接来自 AndroidLiquidGlass 实测组件）

以下尺寸均为逻辑像素（`dp` / CSS `px`），着色器中乘以 `DPR` 转为物理像素：

| 场景 / 组件 | 圆角 | `blur` | `refractionHeight` | `refractionAmount` | `depthEffect` | `chromatic` | 高光样式 | Surface / Tint | 阴影 / 内阴影 |
|---|---|---|---|---|---|---|---|---|---|
| **Glass Playground 透镜** | `0.5×min/2` | `0`（可调 0–32） | `0.2×min×0.5` | `0.2×min` | `true` | 可调 `0..1` | `Plain` (`0.38`) | 无（纯透） | 默认外阴影 (`24`, `0.10`) |
| **Control Sheet 磨砂底板** | `32` | `4` | `16` | `32` | `false` | `0` | `Plain` (`0.38`) | `White @ 0.50` | 默认外阴影 |
| **LiquidButton（透明/白/有色）** | Capsule | `2` | `12` | `24` | `false` | `0` | `Default` (`45°`, `f=1`, `0.5`) | 透明 / `White@0.3` / `Hue + Tint@0.75` | 默认外阴影 |
| **LiquidToggle 拇指（按压态 p）** | Capsule (`40×24`) | `8*(1-p)` | `5*p` | `10*p` | `false` | `1.0` | `Ambient` (`w/1.5`, `α=p`) | `White @ (1-p)` | 外 `4, 0.05` / 内 `4*p, α=p` |
| **LiquidSlider 拇指（按压态 p）** | Capsule (`40×24`) | `8*(1-p)` | `10*p` | `14*p` | `false` | `1.0` | `Ambient` (`w/1.5`, `α=p`) | `White @ (1-p)` | 外 `4, 0.05` / 内 `4*p, α=p` |
| **LiquidBottomTabs 外栏** | Capsule (`h=64`) | `8` | `24` | `24` | `false` | `0` | `Default` (`0.5`) | `#FAFAFA @ 0.40`（暗 `#121212 @ 0.40`） | 默认外阴影 |
| **LiquidBottomTabs 浮标（p）** | Capsule (`h=56`) | `0` | `10*p` | `14*p` | `false` | `1.0` | `Default` (`α=p`) | 静 `Black@0.1*(1-p)` / 压 `Black@0.03*p` | 外 `α=p` / 内 `8*p, α=p` |
| **ControlCenter 磁贴** | `34` (`68/2`) | 底图 `4` | `24` | `48` | `true` | `0` | `Default` (动态倾角, `f=2.0`) | `Black @ 0.05`（底图 dim `0.4`） | 无 |
| **Dialog 弹窗** | `48` | 亮 `16` / 暗 `8` | `24` | `48` | `true` | `0` | `Plain` | `#FAFAFA @ 0.60` + `brightness +0.2` | 默认外阴影 |
| **Magnifier 放大镜（1.5×）** | Capsule (`128×96`) | `0` | `8` | `24` | `true` | `1.0` | `Default` | 无 | 默认外阴影 + 内 `16` |
| **Adaptive Luminance** | `24` | 亮 `8→16` / 暗 `8→2` | `24` | `min/2` | `true` | `0` | `Plain` | `l=sgn(2L-1)(2L-1)²` 动态改亮/对比度 | 默认外阴影 |
| **LockScreen 时钟（贴图 SDF）** | SDF 纹理 | `2` | `48` | 纹理驱动 | — | `0` | 双侧斜面乘光 | `White@0.25` + `b=-0.1, c=0.75, s=1.5` | 无 |

### 弹簧物理参数起点（`DampedDragAnimation` / `InteractiveHighlight`）

| 动画通道 | 阻尼比 `ζ` | 刚度 `k` | 用途 |
|---|---|---|---|
| `value` | `1.0` | `1000` | 滑块/开关/Tab 位置跟随（无过冲） |
| `velocity` | `0.5` | `300` | 速度平滑估算（驱动果冻拉伸） |
| `pressProgress` | `1.0`（按钮 `0.5`） | `1000`（按钮 `300`） | 透明化与内阴影过渡 |
| `scaleX` / `scaleY` | `0.6` / `0.7` | `250` | 按压弹起与惯性回弹（X 比 Y 更弹） |
| `InteractiveHighlight` | `0.5` | `300` | 按压径向高光与手指拖拽橡皮筋 |

## 接线检查清单与症状排查

### 上线前必查 6 项

1. **高 DPI 同步**：所有尺寸、半径、模糊半径、`refractionHeight/Amount`、`highlightWidth`、阴影偏移全部乘以 `devicePixelRatio`；窗口 `resize` 时重建匹配物理分辨率的 FBO。
2. **禁止读写同一 FBO**：Layer-2 玻璃采样 `layer1FBO` 时，输出目标必须是屏幕（`null`）或另一张 FBO，绝不能反馈采样自身（WebGL 会触发 `GL_INVALID_OPERATION` 黑屏）。
3. **2D Canvas 纹理预乘 Alpha**：叠加到 WebGL 的文字/图标 Canvas 必须设置 `UNPACK_PREMULTIPLY_ALPHA_WEBGL = true` 并使用 `gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)`，否则字边缘有黑边。
4. **外阴影扩展绘制包围盒**：每个玻璃元件的绘制 Quad 必须向外扩展 `shadowRadius * 2.5 + max(|offsetX|, |offsetY|)`，否则外阴影在矩形框处被硬裁切。
5. **UV 边缘钳制**：折射后的 `samplePx` 必须 `clamp` 到 `[0.5, resolution - 0.5]`，纹理使用 `CLAMP_TO_EDGE`，防止屏幕边缘处折射采样越界黑边或重复平铺。
6. **sRGB 色彩空间一致性**：使用标准 `RGBA8` 纹理与默认帧缓冲（display-referred sRGB），确保 `ColorMatrix`、`Plus` 加色高光和 `BlendMode.Hue` 的观感与 Android/Skia 完全一致。

### 症状快速定位

| 症状 | 根因 | 修复方式 |
|---|---|---|
| 玻璃圆心或圆角接缝有黑色单像素噪点 | `normalize(vec2(0.0))` 在 ANGLE/D3D11 输出 `NaN` | 用 `safeNormalize` 与 `nonZeroSign` |
| 玻璃边不像凸透镜、像往里塌的暗框 | `refractionAmount` 忘了取负号 | 强制 `d = circleMap(...) * (-uRefractionAmount)` |
| 圆角到直边交界处有一道明显折射折线 | 梯度直接用了 `radius` 而非 `1.5×` 扩展半径 | 折射与高光梯度统一用 `min(radius * 1.5, min(halfW, halfH))` |
| 水平/垂直直边也出现彩虹拖影 | 没乘象限双曲因子 | 乘 `(centeredCoord.x * centeredCoord.y) / (halfSize.x * halfSize.y)` |
| 玻璃内部发灰浑浊 | 外阴影没挖空内部，透过了半透明玻璃 | 外阴影严格乘 `(1.0 - insideMask)` |
| 按钮或透镜放大/旋转时，背景跟着变形 | 在局部空间直接加偏移未做逆变换 | 屏幕像素经逆变换求 SDF，位移向量经正变换线性部回屏幕空间采样 |
| 模糊边缘出现“清晰重影叠加糊底” | 用尖锐图与高档模糊图 `mix` 插值冒充小模糊 | 改用真实 2-Pass 分离式高斯模糊分桶缓存 |
| 彩色液态按钮发灰不通透 | 直接 `mix` 叠加了半透明颜色 | 先做 W3C `blendHue(dst, tint)`，再叠 `tint @ 0.75` |
