// WebGL2 / GLSL ES 3.00 shaders strictly ported from .agents/skills/webgl-liquid-glass
// Preserves all 5 optical invariants:
// 1. Negative convex refraction (circleMap * (-refractionAmount))
// 2. 1.5x expanded gradRadius for G2-like smooth optical transitions
// 3. Quadrant-modulated 7-band energy-conserving chromatic aberration
// 4. Inverse-transform sampling (world stays still while glass scales/stretches)
// 5. Hollow analytical Gaussian outer shadow (* (1.0 - insideMask))

export const QUAD_VERT = `#version 300 es
precision highp float;

// Unit quad: (-1,-1), (1,-1), (-1,1), (1,1)
in vec2 aPos;
out vec2 vUV;

uniform vec2 uResolution;   // Canvas physical pixels (W, H)
uniform vec2 uCenter;       // Element center in top-left physical px
uniform vec2 uSize;         // Unscaled element size (w, h) in physical px
uniform vec2 uScale;        // Spring scale (scaleX, scaleY)
uniform float uRotation;    // Clockwise rotation in radians
uniform float uExpand;      // Extra margin for outer shadow + AA

void main() {
    // aPos.y = -1 is top of element, +1 is bottom; canvas textures have FLIP_Y=true so vUV.y=1 is top
    vUV = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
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
`;

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;

in vec2 aPos;
out vec2 vUV;

void main() {
    vUV = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Renders the exact viewport-aligned page backdrop inside the Navbar band into sceneFBO:
// body base color + live PixelWeatherBackground canvas + AmbientPixelBackground
// (1.5rem pixel grid, 3 iridescent radial orbs, optional terminal CRT scanlines)
// + live scrolled <main> DOM proxy strip.
export const SCENE_BACKDROP_FRAG = `#version 300 es
precision highp float;

in vec2 vUV;

uniform vec2 uBandOrigin;       // Top-left of WebGL canvas in viewport CSS px
uniform vec2 uBandSize;         // Size of WebGL canvas in CSS px
uniform vec2 uViewportSize;     // window.innerWidth, window.innerHeight in CSS px
uniform float uRootFontSize;    // Computed root html font-size in CSS px (scales on 2K/4K)
uniform float uDark;            // 1.0 dark theme, 0.0 light theme
uniform float uTerminal;        // 1.0 terminal mode, 0.0 standard mode
uniform float uTime;            // Seconds (for subtle orb pulse matching CSS)
uniform float uHasWeather;      // 1.0 if PixelWeatherBackground canvas is active
uniform sampler2D uWeatherTex;  // Live weather pixel canvas (NEAREST)
uniform float uHasScrollProxy;  // 1.0 if scrolled <main> strip has pixels
uniform sampler2D uScrollProxyTex; // Premultiplied RGBA proxy of scrolled <main> strip

out vec4 outColor;

vec3 compositeOver(vec3 dst, vec3 src, float alpha) {
    return mix(dst, src, clamp(alpha, 0.0, 1.0));
}

void main() {
    // Convert FBO UV (bottom-left origin) to viewport top-left CSS px
    vec2 localCss = vec2(vUV.x * uBandSize.x, (1.0 - vUV.y) * uBandSize.y);
    vec2 vp = uBandOrigin + localCss;
    vec2 vpUV = clamp(vp / max(uViewportSize, vec2(1.0)), vec2(0.0), vec2(1.0));

    // 1) Base body background (--bg-primary)
    vec3 col = mix(vec3(0.9333, 0.9529, 0.9765), vec3(0.0235, 0.0353, 0.0745), uDark);

    // 2) Live PixelWeatherBackground canvas (fixed inset-0 z-0)
    if (uHasWeather > 0.5) {
        // Weather canvas is uploaded with UNPACK_FLIP_Y_WEBGL = true so UV y=1 is viewport top
        vec4 weather = texture(uWeatherTex, vec2(vpUV.x, 1.0 - vpUV.y));
        // Weather canvas uses premultiplied alpha when composited over body
        col = col * (1.0 - weather.a) + weather.rgb;
    }

    // 3) AmbientPixelBackground: Base pixel grid matrix (1.5rem cells, opacity 0.9)
    float gridCell = max(12.0, 1.5 * uRootFontSize);
    vec2 cellPos = mod(vp, gridCell);
    float onLine = (cellPos.x < 1.0 || cellPos.y < 1.0) ? 1.0 : 0.0;
    vec3 gridRgb = mix(vec3(0.0588, 0.0902, 0.1647), vec3(0.2196, 0.7412, 0.9725), uDark);
    float gridAlpha = mix(0.045, 0.055, uDark) * 0.9 * onLine;
    col = compositeOver(col, gridRgb, gridAlpha);

    // 4) AmbientPixelBackground: Iridescent radial glow orbs (rem-scaled)
    float rem = max(12.0, uRootFontSize);
    float pulse = 0.88 + 0.12 * sin(uTime * 1.1);

    // Orb 1: top-left (-top-28 -left-24, w/h 30rem, blur 110px)
    vec2 orb1Center = vec2(-6.0 + 15.0, -7.0 + 15.0) * rem;
    float orb1R = 15.0 * rem + 110.0;
    float d1 = length(vp - orb1Center) / orb1R;
    float w1 = exp(-d1 * d1 * 2.6) * pulse;
    vec3 orb1Std = mix(vec3(0.2196, 0.7412, 0.9725), vec3(0.0235, 0.7137, 0.8314), uDark);
    vec3 orb1Term = vec3(0.0627, 0.7255, 0.5059);
    float orb1A = mix(mix(0.25, 0.22, uDark), mix(0.20, 0.22, uDark), uTerminal);
    col = compositeOver(col, mix(orb1Std, orb1Term, uTerminal), w1 * orb1A);

    // Orb 2: right-mid (top 1/3, -right-28, w/h 28rem, blur 120px)
    vec2 orb2Center = vec2(uViewportSize.x + 7.0 * rem - 14.0 * rem, uViewportSize.y * 0.333 + 14.0 * rem);
    float orb2R = 14.0 * rem + 120.0;
    float d2 = length(vp - orb2Center) / orb2R;
    float w2 = exp(-d2 * d2 * 2.6);
    vec3 orb2Std = mix(vec3(0.9569, 0.4471, 0.7137), vec3(0.8510, 0.2745, 0.9373), uDark);
    vec3 orb2Term = mix(vec3(0.0235, 0.7137, 0.8314), vec3(0.0549, 0.6471, 0.9137), uDark);
    col = compositeOver(col, mix(orb2Std, orb2Term, uTerminal), w2 * 0.20);

    // Orb 3: bottom (-bottom-32 left-1/3, w 32rem h 26rem, blur 130px)
    vec2 orb3Center = vec2(uViewportSize.x * 0.333 + 16.0 * rem, uViewportSize.y + 8.0 * rem - 13.0 * rem);
    float orb3R = 15.0 * rem + 130.0;
    float d3 = length(vp - orb3Center) / orb3R;
    float w3 = exp(-d3 * d3 * 2.6);
    vec3 orb3Std = mix(vec3(0.9882, 0.8275, 0.3020), vec3(0.4863, 0.2275, 0.9294), uDark);
    vec3 orb3Term = mix(vec3(0.3882, 0.4000, 0.9451), vec3(0.0784, 0.7216, 0.6510), uDark);
    float orb3A = mix(mix(0.15, 0.20, uDark), mix(0.15, 0.18, uDark), uTerminal);
    col = compositeOver(col, mix(orb3Std, orb3Term, uTerminal), w3 * orb3A);

    // 5) Optional Terminal CRT scanlines
    if (uTerminal > 0.5) {
        float scan = step(2.0, mod(vp.y, 4.0));
        vec3 scanCol = mix(vec3(0.0588, 0.0902, 0.1647), vec3(0.0), uDark);
        float scanA = mix(0.04, 0.16, uDark) * 0.55 * scan;
        col = compositeOver(col, scanCol, scanA);
    }

    // 6) Scrolled <main> DOM strip proxy (premultiplied RGBA)
    if (uHasScrollProxy > 0.5) {
        vec4 proxy = texture(uScrollProxyTex, vUV);
        col = col * (1.0 - proxy.a) + proxy.rgb;
    }

    outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// 2-Pass separable Gaussian blur with hardware bilinear tap merging (references/shaders.md §3)
export const GAUSSIAN_BLUR_FRAG = `#version 300 es
precision highp float;

in vec2 vUV;
uniform sampler2D uSource;
uniform vec2 uDirection; // (1/W, 0) or (0, 1/H)
uniform float uSigma;    // Gaussian sigma in target texture pixels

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
`;

// Simple premultiplied-alpha texture blit (used for HiDPI 2D canvas tab labels)
export const TEX_BLIT_FRAG = `#version 300 es
precision highp float;

in vec2 vUV;
uniform sampler2D uTex;
uniform float uOpacity;

out vec4 outColor;

void main() {
    // Canvas textures uploaded with FLIP_Y = true & UNPACK_PREMULTIPLY_ALPHA_WEBGL = true
    vec4 c = texture(uTex, vUV);
    outColor = c * uOpacity;
}
`;

// Subtle recessed capsule trough for the 4-tab track inside Layer-1
export const TRACK_RECESS_FRAG = `#version 300 es
precision highp float;

uniform vec2 uResolution;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform vec2 uScale;
uniform float uRotation;
uniform vec4 uCornerRadii;
uniform vec4 uFillColor;
uniform vec4 uBorderColor;
uniform float uBorderWidth;

out vec4 outColor;

vec2 rotate2D(vec2 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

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

void main() {
    vec2 fragPx = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
    vec2 centeredCoord = rotate2D(fragPx - uCenter, -uRotation) / max(uScale, vec2(1e-4));
    vec2 halfSize = uSize * 0.5;
    float maxR = min(halfSize.x, halfSize.y);
    vec4 clampedRadii = min(uCornerRadii, vec4(maxR));
    float radius = radiusAt(centeredCoord, clampedRadii);
    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    float pxPerLocal = max(length(vec2(dFdx(sd), dFdy(sd))), 1e-4);
    float sdPx = sd / pxPerLocal;

    float inside = smoothstep(0.5, -0.5, sdPx);
    if (inside <= 0.001) discard;

    float inner = smoothstep(0.5, -0.5, sdPx + uBorderWidth);
    float borderMask = clamp(inside - inner, 0.0, 1.0);

    // Premultiplied alpha compositing: border over fill
    vec4 fillPm = vec4(uFillColor.rgb * uFillColor.a, uFillColor.a) * inside;
    vec4 borderPm = vec4(uBorderColor.rgb * uBorderColor.a, uBorderColor.a) * borderMask;
    outColor = borderPm + fillPm * (1.0 - borderPm.a);
}
`;

// Unified Liquid Glass Fragment Shader (1:1 port of references/shaders.md §2,
// outputting premultiplied alpha for exact WebGL blendFunc(ONE, ONE_MINUS_SRC_ALPHA))
export const LIQUID_GLASS_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uBackdrop;        // Blurred or Layer-1/Accent backdrop texture
uniform vec2 uResolution;           // Physical px (W, H)

// Geometry & transform (physical px, top-left origin, Y down)
uniform vec2 uCenter;
uniform vec2 uSize;
uniform vec2 uScale;
uniform float uRotation;
uniform vec4 uCornerRadii;          // (topLeft, topRight, bottomRight, bottomLeft)

// Backdrop zoom/offset (default scale=1, offset=0)
uniform float uBackdropScale;
uniform vec2 uBackdropOffset;

// Refraction & chromatic aberration
uniform float uRefractionHeight;    // physical px
uniform float uRefractionAmount;    // positive; negated inside for convex lens
uniform float uDepthEffect;         // 0.0 or 1.0
uniform float uChromaticAberration; // 0.0 off .. 1.0 full 7-band

// Rec.709 ColorControls (vibrancy: b=0, c=1, s=1.5)
uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;

// Surface tint (W3C Hue + alpha) & surface overlay
uniform vec4 uTintColor;            // rgb, a (0 = off)
uniform vec4 uSurfaceColor;         // rgb, a

// Edge highlight (0=None, 1=Default(Plus), 2=Ambient(SrcOver), 3=Plain(Plus))
uniform int uHighlightType;
uniform vec4 uHighlightColor;
uniform float uHighlightWidth;      // physical px
uniform float uHighlightBlur;       // physical px
uniform float uHighlightAngle;      // radians (default PI/4)
uniform float uHighlightFalloff;    // default 1.0
uniform float uHighlightAlpha;      // 0..1

// Outer shadow (hollowed inside glass)
uniform vec4 uShadowColor;
uniform float uShadowRadius;        // physical px
uniform vec2 uShadowOffset;         // physical px

// Inner shadow (top recessed crescent)
uniform vec4 uInnerShadowColor;
uniform float uInnerShadowRadius;   // physical px
uniform vec2 uInnerShadowOffset;    // physical px

// Interactive press radial highlight
uniform float uPressProgress;       // 0..1
uniform vec2 uPressPos;             // local px [0..w, 0..h]

out vec4 outColor;

// ---------- Numerical safety guards (ANGLE / D3D11 NaN prevention) ----------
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

// ---------- Analytical rounded-rect SDF & gradient (Shaders.kt 1:1) ----------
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

// ---------- Evan Wallace analytical Gaussian rounded-box shadow ----------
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

// ---------- Rec.709 ColorControls (ColorFilter.kt 1:1) ----------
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

    // Inverse transform to unscaled element-local coordinates (world stays still)
    vec2 rel = fragPx - uCenter;
    vec2 rotRel = rotate2D(rel, -uRotation);
    vec2 centeredCoord = rotRel / max(uScale, vec2(1e-4));

    vec2 halfSize = uSize * 0.5;
    float maxR = min(halfSize.x, halfSize.y);
    vec4 clampedRadii = min(uCornerRadii, vec4(maxR));
    float radius = radiusAt(centeredCoord, clampedRadii);
    float sd = sdRoundedRect(centeredCoord, halfSize, radius);

    // Scale-invariant physical pixel AA & constant highlight stroke width
    float pxPerLocal = max(length(vec2(dFdx(sd), dFdy(sd))), 1e-4);
    float sdPx = sd / pxPerLocal;
    float insideMask = smoothstep(0.5, -0.5, sdPx);

    // 1) Outer shadow (strictly hollowed inside glass)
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
        outColor = vec4(shadowOut.rgb * shadowOut.a, shadowOut.a);
        return;
    }

    // 2) Convex refraction + 7-band energy-conserving chromatic aberration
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

    // 5) Interactive press radial highlight (Plus additive)
    if (uPressProgress > 0.001) {
        vec2 localPx = centeredCoord + halfSize;
        float glowR = min(uSize.x, uSize.y) * 1.5;
        float dist = distance(localPx, clamp(uPressPos, vec2(0.0), uSize));
        float spot = smoothstep(glowR, glowR * 0.5, dist);
        rgb = min(vec3(1.0), rgb + vec3((0.08 + 0.15 * spot) * uPressProgress));
    }

    // 6) Edge highlight (Default / Ambient / Plain via analytical erf convolution)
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
            // Default diagonal additive specular with subtle hairline Fresnel glass perimeter
            float diag = pow(abs(dDot), uHighlightFalloff);
            float intensity = 0.14 + 0.86 * diag;
            rgb = min(vec3(1.0), rgb + uHighlightColor.rgb * (uHighlightColor.a * uHighlightAlpha * intensity * rimMask));
        } else if (uHighlightType == 2) {
            float intensity = pow(abs(dDot), uHighlightFalloff);
            float t = step(0.0, dDot);
            float a = clamp(uHighlightColor.a * uHighlightAlpha * intensity * rimMask, 0.0, 1.0);
            rgb = mix(rgb, vec3(t), a);
        } else if (uHighlightType == 3) {
            rgb = min(vec3(1.0), rgb + uHighlightColor.rgb * (uHighlightColor.a * uHighlightAlpha * rimMask));
        }
    }

    // 7) Inner shadow (top recessed crescent)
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

    // Composite glass body over outer shadow in AA band, output premultiplied alpha
    float outA = insideMask + shadowOut.a * (1.0 - insideMask);
    vec3 outPremul = rgb * insideMask + shadowOut.rgb * (shadowOut.a * (1.0 - insideMask));
    outColor = vec4(outPremul, outA);
}
`;
