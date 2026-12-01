# WebGL2 Liquid Glass — GLSL ES 3.00 完整着色器参考

本参考直接对应 `AndroidLiquidGlass` (`Shaders.kt`, `ColorFilter.kt`, `HighlightStyle.kt`, `ShadowModifier.kt`, `InnerShadowModifier.kt`, `InteractiveHighlight.kt`, `SdfShader.kt`) 的 1:1 数学移植，并已加入 Windows ANGLE/D3D11 安全护栏、硬件导数抗锯齿和解析高斯阴影。

---

## 1. 通用顶点着色器（单元件扩展 Quad）

按元件中心、缩放、旋转和阴影外扩边距生成精准的裁剪空间四边形，避免每个玻璃元件全屏着色浪费像素填充率：

```glsl
#version 300 es
precision highp float;

// Unit quad: (-1,-1), (1,-1), (-1,1), (1,1)
in vec2 aPos;

uniform vec2 uResolution;   // 视口物理像素尺寸 (W, H)
uniform vec2 uCenter;       // 元件中心（左上角坐标系，物理像素）
uniform vec2 uSize;         // 元件未缩放尺寸 (w, h)（物理像素）
uniform vec2 uScale;        // 缩放 (scaleX, scaleY)
uniform float uRotation;    // 顺时针旋转角（弧度）
uniform float uExpand;      // 外扩像素（覆盖外阴影与抗锯齿边缘）

void main() {
    vec2 halfExtent = uSize * 0.5 * abs(uScale) + vec2(uExpand);
    vec2 local = aPos * halfExtent;
    float c = cos(uRotation);
    float s = sin(uRotation);
    vec2 worldPx = uCenter + vec2(c * local.x - s * local.y, s * local.x + c * local.y);

    vec2 ndc = vec2(
        (worldPx.x / uResolution.x) * 2.0 - 1.0,
        1.0 - (worldPx.y / uResolution.y) * 2.0
    );
    gl_Position = vec4(ndc, 0.0, 1.0);
}
```

---

## 2. 统一液态玻璃片段着色器（`liquidGlass.frag.glsl`）

支持全部特性：外阴影挖空、四独立圆角 SDF、凸透镜折射、`depthEffect`、7 波段能量守恒色散、Rec.709 `ColorControls`、W3C `BlendMode.Hue` 着色、Surface 填充、按压径向光晕、`Default/Ambient/Plain` 三种高光、内阴影、以及 `Magnifier` 放大/偏移采样。

```glsl
#version 300 es
precision highp float;

uniform sampler2D uBackdrop;        // 已按需模糊后的背景纹理
uniform vec2 uResolution;           // 物理像素 (W, H)

// 几何与变换（物理像素，左上角原点，Y 向下）
uniform vec2 uCenter;
uniform vec2 uSize;
uniform vec2 uScale;
uniform float uRotation;
uniform vec4 uCornerRadii;          // (topLeft, topRight, bottomRight, bottomLeft)

// 背景放大/偏移（默认 scale=1, offset=0；Magnifier 为 1.5 与 (0, 80dp)）
uniform float uBackdropScale;
uniform vec2 uBackdropOffset;

// 折射与色散
uniform float uRefractionHeight;    // 物理像素
uniform float uRefractionAmount;    // 正值；着色器内部自动取负实现向内凸透镜采样
uniform float uDepthEffect;         // 0.0 或 1.0
uniform float uChromaticAberration; // 0.0 关闭；1.0 对应原版 true

// 色彩矩阵（Vibrancy = brightness:0, contrast:1, saturation:1.5）
uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;

// 表面着色（Tint 先 Hue 再 alpha 混合；Surface 为 SrcOver）
uniform vec4 uTintColor;            // rgb=颜色, a=覆盖不透明度(按钮0.75; 0关闭)
uniform vec4 uSurfaceColor;         // rgb=颜色, a=覆盖不透明度

// 高光（type: 0=None, 1=Default(Plus), 2=Ambient(SrcOver), 3=Plain(Plus)）
uniform int uHighlightType;
uniform vec4 uHighlightColor;       // Default/Plain 颜色与不透明度
uniform float uHighlightWidth;      // 物理像素
uniform float uHighlightBlur;       // 物理像素
uniform float uHighlightAngle;      // 弧度（默认 PI/4 = 45°）
uniform float uHighlightFalloff;    // 默认 1.0（ControlCenter 2.0）
uniform float uHighlightAlpha;      // 整体高光透明度 0..1

// 外阴影（挖空玻璃内部）
uniform vec4 uShadowColor;          // rgb, a
uniform float uShadowRadius;        // 物理像素
uniform vec2 uShadowOffset;         // 物理像素

// 内阴影（顶部凹陷新月）
uniform vec4 uInnerShadowColor;     // rgb, a
uniform float uInnerShadowRadius;   // 物理像素
uniform vec2 uInnerShadowOffset;    // 物理像素

// 交互按压光晕（InteractiveHighlight）
uniform float uPressProgress;       // 0..1
uniform vec2 uPressPos;             // 局部像素坐标 [0..w, 0..h]

out vec4 outColor;

// ---------- 数值安全工具 ----------
vec2 safeNormalize(vec2 v) {
    float len = length(v);
    return len > 1e-5 ? v / len : vec2(0.0);
}

vec2 nonZeroSign(vec2 v) {
    return vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0);
}

vec2 rotate2D(vec2 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

vec2 pxToUV(vec2 px) {
    vec2 clamped = clamp(px, vec2(0.5), uResolution - vec2(0.5));
    return vec2(clamped.x / uResolution.x, 1.0 - clamped.y / uResolution.y);
}

// ---------- 圆角矩形 SDF & 解析梯度（1:1 源自 Shaders.kt）----------
float radiusAt(vec2 p, vec4 radii) {
    if (p.x >= 0.0) {
        return p.y <= 0.0 ? radii.y : radii.z;
    } else {
        return p.y <= 0.0 ? radii.x : radii.w;
    }
}

float sdRoundedRect(vec2 p, vec2 halfSize, float radius) {
    vec2 cornerCoord = abs(p) - (halfSize - vec2(radius));
    float outside = length(max(cornerCoord, 0.0)) - radius;
    float inside = min(max(cornerCoord.x, cornerCoord.y), 0.0);
    return outside + inside;
}

vec2 gradSdRoundedRect(vec2 p, vec2 halfSize, float radius) {
    vec2 cornerCoord = abs(p) - (halfSize - vec2(radius));
    if (cornerCoord.x >= 0.0 || cornerCoord.y >= 0.0) {
        return nonZeroSign(p) * safeNormalize(max(cornerCoord, 0.0));
    } else {
        float gradX = step(cornerCoord.y, cornerCoord.x);
        return nonZeroSign(p) * vec2(gradX, 1.0 - gradX);
    }
}

float circleMap(float x) {
    return 1.0 - sqrt(max(0.0, 1.0 - x * x));
}

// ---------- Evan Wallace 解析高斯圆角矩形阴影 ----------
vec4 erf4(vec4 x) {
    vec4 s = sign(x);
    vec4 a = abs(x);
    x = 1.0 + (0.278393 + (0.230389 + 0.078108 * (a * a)) * a) * a;
    x *= x;
    return s - s / (x * x);
}

float erf1(float x) {
    float s = sign(x);
    float a = abs(x);
    float t = 1.0 + (0.278393 + (0.230389 + 0.078108 * (a * a)) * a) * a;
    t *= t;
    return s - s / (t * t);
}

float roundedBoxShadowX(float x, float y, float sigma, float corner, vec2 halfSize) {
    float delta = min(halfSize.y - corner - abs(y), 0.0);
    float curved = halfSize.x - corner + sqrt(max(0.0, corner * corner - delta * delta));
    vec2 integral = 0.5 + 0.5 * erf4(vec4(x + curved, x - curved, 0.0, 0.0) * (0.70710678 / sigma)).xy;
    return integral.x - integral.y;
}

float roundedBoxShadow(vec2 point, vec2 halfSize, float sigma, float corner) {
    if (sigma <= 0.5) {
        return smoothstep(0.5, -0.5, sdRoundedRect(point, halfSize, corner));
    }
    float low = point.y - halfSize.y;
    float high = point.y + halfSize.y;
    float start = clamp(-3.0 * sigma, low, high);
    float end = clamp(3.0 * sigma, low, high);
    float stepSize = (end - start) / 4.0;
    float y = start + stepSize * 0.5;
    float value = 0.0;
    for (int i = 0; i < 4; i++) {
        value += roundedBoxShadowX(point.x, point.y - y, sigma, corner, halfSize)
               * exp(-0.5 * (y * y) / (sigma * sigma)) * stepSize;
        y += stepSize;
    }
    return clamp(value / (2.50662827 * sigma), 0.0, 1.0);
}

// ---------- W3C Compositing: BlendMode.Hue ----------
float w3cLum(vec3 c) { return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; }

vec3 w3cClipColor(vec3 c) {
    float l = w3cLum(c);
    float n = min(min(c.r, c.g), c.b);
    float x = max(max(c.r, c.g), c.b);
    if (n < 0.0) c = l + ((c - l) * l) / max(l - n, 1e-5);
    if (x > 1.0) c = l + ((c - l) * (1.0 - l)) / max(x - l, 1e-5);
    return clamp(c, 0.0, 1.0);
}

vec3 w3cSetLum(vec3 c, float l) {
    return w3cClipColor(c + vec3(l - w3cLum(c)));
}

float w3cSat(vec3 c) {
    return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
}

vec3 w3cSetSat(vec3 c, float s) {
    float cmin = min(min(c.r, c.g), c.b);
    float cmax = max(max(c.r, c.g), c.b);
    if (cmax > cmin) {
        return (c - vec3(cmin)) * (s / (cmax - cmin));
    }
    return vec3(0.0);
}

vec3 blendHue(vec3 dst, vec3 src) {
    return w3cSetLum(w3cSetSat(src, w3cSat(dst)), w3cLum(dst));
}

// ---------- Rec.709 ColorControls（1:1 源自 ColorFilter.kt）----------
vec3 applyColorControls(vec3 rgb) {
    float invSat = 1.0 - uSaturation;
    vec3 lumaW = vec3(0.213, 0.715, 0.072) * invSat;
    float luma = dot(rgb, lumaW);
    vec3 saturated = rgb * uSaturation + vec3(luma);
    float t = 0.5 - uContrast * 0.5 + uBrightness;
    return clamp(saturated * uContrast + vec3(t), 0.0, 1.0);
}

void main() {
    vec2 fragPx = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);

    // 逆变换到未缩放的元件中心局部坐标
    vec2 rel = fragPx - uCenter;
    vec2 rotRel = rotate2D(rel, -uRotation);
    vec2 centeredCoord = rotRel / max(uScale, vec2(1e-4));

    vec2 halfSize = uSize * 0.5;
    float maxR = min(halfSize.x, halfSize.y);
    vec4 clampedRadii = min(uCornerRadii, vec4(maxR));
    float radius = radiusAt(centeredCoord, clampedRadii);
    float sd = sdRoundedRect(centeredCoord, halfSize, radius);

    // 换算到屏幕物理像素距离，确保任意缩放下抗锯齿与描边宽度恒定
    float pxPerLocal = max(length(vec2(dFdx(sd), dFdy(sd))), 1e-4);
    float sdPx = sd / pxPerLocal;
    float insideMask = smoothstep(0.5, -0.5, sdPx);

    // 1) 外阴影（严格挖空玻璃内部）
    vec4 shadowOut = vec4(0.0);
    if (uShadowColor.a > 0.001 && uShadowRadius > 0.0 && insideMask < 0.999) {
        float avgR = (clampedRadii.x + clampedRadii.y + clampedRadii.z + clampedRadii.w) * 0.25;
        vec2 shadowScale = abs(uScale);
        vec2 shadowLocalOffset = rotate2D(uShadowOffset, -uRotation) / max(shadowScale, vec2(1e-4));
        float sigma = max(0.5, uShadowRadius * 0.57735 + 0.5) / max(0.5 * (shadowScale.x + shadowScale.y), 1e-4);
        float sVal = roundedBoxShadow(centeredCoord - shadowLocalOffset, halfSize, sigma, avgR);
        float a = sVal * uShadowColor.a * (1.0 - insideMask);
        shadowOut = vec4(uShadowColor.rgb, a);
    }

    if (insideMask <= 0.001) {
        if (shadowOut.a <= 0.001) discard;
        outColor = shadowOut;
        return;
    }

    // 2) 折射 + 7 波段光谱色散
    vec2 baseSamplePx = uCenter + (fragPx - uCenter) / max(uBackdropScale, 1e-4) + uBackdropOffset;
    vec4 glassColor;

    if (uRefractionHeight > 0.0 && uRefractionAmount > 0.0 && -sd < uRefractionHeight) {
        float sdC = min(sd, 0.0);
        float d = circleMap(clamp(1.0 - (-sdC) / uRefractionHeight, 0.0, 1.0)) * (-uRefractionAmount);
        float gradRadius = min(radius * 1.5, maxR);
        vec2 grad = safeNormalize(
            gradSdRoundedRect(centeredCoord, halfSize, gradRadius)
            + uDepthEffect * safeNormalize(centeredCoord)
        );
        vec2 worldDisp = rotate2D((d * grad) * uScale, uRotation) / max(uBackdropScale, 1e-4);
        vec2 refractedPx = baseSamplePx + worldDisp;

        if (uChromaticAberration > 0.001) {
            float dispIntensity = uChromaticAberration
                                * ((centeredCoord.x * centeredCoord.y) / max(halfSize.x * halfSize.y, 1.0));
            vec2 dispPx = worldDisp * dispIntensity;

            vec4 acc = vec4(0.0);
            vec4 cRed    = texture(uBackdrop, pxToUV(refractedPx + dispPx));
            vec4 cOrange = texture(uBackdrop, pxToUV(refractedPx + dispPx * (2.0 / 3.0)));
            vec4 cYellow = texture(uBackdrop, pxToUV(refractedPx + dispPx * (1.0 / 3.0)));
            vec4 cGreen  = texture(uBackdrop, pxToUV(refractedPx));
            vec4 cCyan   = texture(uBackdrop, pxToUV(refractedPx - dispPx * (1.0 / 3.0)));
            vec4 cBlue   = texture(uBackdrop, pxToUV(refractedPx - dispPx * (2.0 / 3.0)));
            vec4 cPurple = texture(uBackdrop, pxToUV(refractedPx - dispPx));

            acc.r = (cRed.r + cOrange.r + cYellow.r) / 3.5 + cPurple.r / 7.0;
            acc.g = cOrange.g / 7.0 + (cYellow.g + cGreen.g + cCyan.g) / 3.5;
            acc.b = (cCyan.b + cBlue.b + cPurple.b) / 3.0;
            acc.a = (cRed.a + cOrange.a + cYellow.a + cGreen.a + cCyan.a + cBlue.a + cPurple.a) / 7.0;
            glassColor = acc;
        } else {
            glassColor = texture(uBackdrop, pxToUV(refractedPx));
        }
    } else {
        glassColor = texture(uBackdrop, pxToUV(baseSamplePx));
    }

    // 3) Vibrancy / ColorControls
    vec3 rgb = applyColorControls(glassColor.rgb);

    // 4) Surface Tint (W3C Hue + Alpha) & Surface Color
    if (uTintColor.a > 0.001) {
        rgb = blendHue(rgb, uTintColor.rgb);
        rgb = mix(rgb, uTintColor.rgb, uTintColor.a);
    }
    if (uSurfaceColor.a > 0.001) {
        rgb = mix(rgb, uSurfaceColor.rgb, uSurfaceColor.a);
    }

    // 5) 交互按压光晕（InteractiveHighlight，加色 Plus）
    if (uPressProgress > 0.001) {
        vec2 localPx = centeredCoord + halfSize;
        float glowR = min(uSize.x, uSize.y) * 1.5;
        float dist = distance(localPx, clamp(uPressPos, vec2(0.0), uSize));
        float spot = smoothstep(glowR, glowR * 0.5, dist);
        rgb = min(vec3(1.0), rgb + vec3((0.08 + 0.15 * spot) * uPressProgress));
    }

    // 6) 边缘高光（Default / Ambient / Plain）
    if (uHighlightType > 0 && uHighlightAlpha > 0.001 && uHighlightWidth > 0.0) {
        float strokeW = max(1.0, ceil(uHighlightWidth));
        float blurSigma = max(0.5, uHighlightBlur * 0.57735 + 0.5);
        float rimBlur = 0.5 * (erf1((sdPx + strokeW) / (1.41421356 * blurSigma))
                             - erf1((sdPx - strokeW) / (1.41421356 * blurSigma)));
        float rimMask = clamp(rimBlur, 0.0, 1.0);

        float gradRadius = min(radius * 1.5, maxR);
        vec2 grad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius);
        vec2 lightDir = vec2(cos(uHighlightAngle), sin(uHighlightAngle));
        float dDot = dot(grad, lightDir);

        if (uHighlightType == 1) {
            // Default: 对角加色高光 (BlendMode.Plus)
            float intensity = pow(abs(dDot), uHighlightFalloff);
            rgb = min(vec3(1.0), rgb + uHighlightColor.rgb * (uHighlightColor.a * uHighlightAlpha * intensity * rimMask));
        } else if (uHighlightType == 2) {
            // Ambient: 黑/白双极边缘 (SrcOver)
            float intensity = pow(abs(dDot), uHighlightFalloff);
            float t = step(0.0, dDot);
            float a = clamp(uHighlightColor.a * uHighlightAlpha * intensity * rimMask, 0.0, 1.0);
            rgb = mix(rgb, vec3(t), a);
        } else if (uHighlightType == 3) {
            // Plain: 均匀加色细边 (BlendMode.Plus)
            rgb = min(vec3(1.0), rgb + uHighlightColor.rgb * (uHighlightColor.a * uHighlightAlpha * rimMask));
        }
    }

    // 7) 内阴影（顶部凹陷新月）
    if (uInnerShadowColor.a > 0.001 && uInnerShadowRadius > 0.0) {
        float avgR = (clampedRadii.x + clampedRadii.y + clampedRadii.z + clampedRadii.w) * 0.25;
        vec2 sScale = abs(uScale);
        float sigma = max(0.5, uInnerShadowRadius * 0.57735 + 0.5) / max(0.5 * (sScale.x + sScale.y), 1e-4);
        vec2 off = rotate2D(uInnerShadowOffset, -uRotation) / max(sScale, vec2(1e-4));
        float bNow = roundedBoxShadow(centeredCoord, halfSize, sigma, avgR);
        float bShift = roundedBoxShadow(centeredCoord - off, halfSize, sigma, avgR);
        float innerA = clamp(bNow * (1.0 - bShift), 0.0, 1.0) * uInnerShadowColor.a;
        rgb = mix(rgb, uInnerShadowColor.rgb, innerA);
    }

    // 在抗锯齿过渡带合成玻璃本体与外阴影
    vec4 glassOut = vec4(rgb, insideMask);
    float outA = glassOut.a + shadowOut.a * (1.0 - glassOut.a);
    vec3 outRGB = (glassOut.rgb * glassOut.a + shadowOut.rgb * shadowOut.a * (1.0 - glassOut.a)) / max(outA, 1e-5);
    outColor = vec4(outRGB, outA);
}
```

---

## 3. 分离式高斯模糊片段着色器（硬件双线性合并采样）

```glsl
#version 300 es
precision highp float;

in vec2 vUV;
uniform sampler2D uSource;
uniform vec2 uDirection; // (1/W, 0) 或 (0, 1/H)
uniform float uSigma;    // 当前目标空间下的高斯 sigma

out vec4 outColor;

void main() {
    if (uSigma <= 0.25) {
        outColor = texture(uSource, vUV);
        return;
    }
    int radius = min(int(ceil(uSigma * 2.5)), 24);
    float twoSigma2 = 2.0 * uSigma * uSigma;

    vec4 sum = texture(uSource, vUV);
    float weightSum = 1.0;

    // 每次循环利用硬件双线性插值合并一对 (i, i+1) 采样，纹理读取减半
    for (int i = 1; i <= 24; i += 2) {
        if (i > radius) break;
        float w1 = exp(-float(i * i) / twoSigma2);
        float w2 = (i + 1 <= radius) ? exp(-float((i + 1) * (i + 1)) / twoSigma2) : 0.0;
        float w = w1 + w2;
        float offset = (float(i) * w1 + float(i + 1) * w2) / max(w, 1e-6);

        vec2 d = uDirection * offset;
        sum += (texture(uSource, clamp(vUV + d, 0.001, 0.999))
              + texture(uSource, clamp(vUV - d, 0.001, 0.999))) * w;
        weightSum += 2.0 * w;
    }
    outColor = sum / weightSum;
}
```

---

## 4. 贴图 SDF 液态玻璃片段着色器（LockScreen 时钟等任意异形）

1:1 对应 `SdfShader.kt`（贴图通道编码：`R = sd*0.5+0.5`, `GB = normal*0.5+0.5`, `A = coverage`）：

```glsl
#version 300 es
precision highp float;

uniform sampler2D uBackdrop;
uniform sampler2D uSdfTex;
uniform vec2 uResolution;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uRefractionHeight;
uniform float uLightAngle;      // 弧度
uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;
uniform vec4 uBackdropTint;     // 原版 LockScreen: White @ 0.25

out vec4 outColor;

vec2 pxToUV(vec2 px) {
    vec2 c = clamp(px, vec2(0.5), uResolution - vec2(0.5));
    return vec2(c.x / uResolution.x, 1.0 - c.y / uResolution.y);
}

float circleMap(float x) { return 1.0 - sqrt(max(0.0, 1.0 - x * x)); }

vec3 applyColorControls(vec3 rgb) {
    float invSat = 1.0 - uSaturation;
    float luma = dot(rgb, vec3(0.213, 0.715, 0.072) * invSat);
    vec3 sat = rgb * uSaturation + vec3(luma);
    float t = 0.5 - uContrast * 0.5 + uBrightness;
    return clamp(sat * uContrast + vec3(t), 0.0, 1.0);
}

void main() {
    vec2 fragPx = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
    vec2 topLeft = uCenter - uSize * 0.5;
    vec2 uv = (fragPx - topLeft) / uSize;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;

    // 注意：clock_sdf 纹理不翻转 Y，直接按 UI 坐标采样 (uv.x, 1.0 - uv.y)
    vec4 v = texture(uSdfTex, vec2(uv.x, 1.0 - uv.y));
    float sd = v.r * 2.0 - 1.0;
    float alpha = smoothstep(0.5, 1.0, v.a);
    if (alpha <= 0.001) discard;
    if (alpha < 1.0) sd = 0.0;

    vec2 nRaw = v.gb * 2.0 - 1.0;
    float nLen = length(nRaw);
    vec2 normal = nLen > 1e-5 ? nRaw / nLen : vec2(0.0, 1.0);

    float intensity = circleMap(clamp(1.0 - min(1.0, -sd * 1.5), 0.0, 1.0));
    vec2 refractedPx = fragPx - intensity * uRefractionHeight * normal;

    vec3 bg = texture(uBackdrop, pxToUV(refractedPx)).rgb;
    bg = mix(bg, uBackdropTint.rgb, uBackdropTint.a);
    vec3 rgb = applyColorControls(bg);

    vec2 lightDir = vec2(cos(uLightAngle), sin(uLightAngle));
    float bevelFront = clamp(dot(normal, lightDir), 0.0, 1.0);
    rgb *= 1.0 + 0.5 * intensity * bevelFront;

    float bevelBack = clamp(dot(normal, -lightDir), 0.0, 1.0);
    rgb *= 1.0 + 0.5 * bevelBack * min(1.0, smoothstep(1.0, 0.0, abs(intensity - 0.25) * 6.0));

    outColor = vec4(clamp(rgb, 0.0, 1.0), alpha);
}
```
