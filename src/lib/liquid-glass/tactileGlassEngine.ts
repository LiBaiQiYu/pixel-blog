// Shared single-context WebGL Tactile Liquid Glass engine (framework-agnostic).
// Implements:
// - 4-octave FBM sapphire/accent liquid caustic border + 1.6px Fresnel bevel
// - Elliptical C-arc optical reveal wavefront synced with SVG 3-tap Snell refraction
// - Dimensionless single-peak meniscus click shockwave + 4-wall physical mirror rebound
// - All pow() bases clamped >= 0.0001 for Windows/ANGLE D3D11 safety

export interface TactileGlassRenderParams {
  width: number;
  height: number;
  radius: number;
  time: number;
  accentRgb: [number, number, number];
  pointerX: number; // 0..1
  pointerY: number; // 0..1
  hoverMix: number; // 0..1
  reveal: number; // 0..1
  /** Wavefront origin X: -0.04 left, 1.04 right, 0.5 top/bottom */
  originX: number;
  /** Wavefront origin Y: 0.5 left/right, -0.04 top, 1.04 bottom */
  originY?: number;
  waveX: number;
  waveY: number;
  waveProgress: number; // 0..1 (>=1 inactive)
  wave2X?: number;
  wave2Y?: number;
  wave2Progress?: number; // 0..1 (>=1 inactive)
  isDark?: boolean;
}

interface SharedTactileEngineState {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

let engine: SharedTactileEngineState | null = null;
let initAttempted = false;
let cachedLensMapUrl: string | null = null;

/**
 * Offscreen 128x128 liquid annular lens normal displacement map (cached once globally).
 * R = 128 + nx * 124, G = 128 + ny * 124, smoothly windowed to neutral rgb(128,128,128) at edge.
 */
export function getLiquidLensDisplacementMap(): string {
  if (cachedLensMapUrl !== null) return cachedLensMapUrl;
  if (typeof document === 'undefined') {
    cachedLensMapUrl = '';
    return '';
  }
  try {
    const S = 128;
    const cv = document.createElement('canvas');
    cv.width = S;
    cv.height = S;
    const ctx = cv.getContext('2d');
    if (!ctx) {
      cachedLensMapUrl = '';
      return '';
    }

    const heightAt = (u: number, v: number): number => {
      const dx = (u - 0.5) * 2;
      const dy = (v - 0.5) * 2;
      const r = Math.hypot(dx, dy);
      if (r >= 0.98) return 0;
      const edgeWindow = Math.pow(Math.max(0, 1 - Math.pow(r / 0.96, 4)), 1.5);
      const ring = Math.exp(-Math.pow((r - 0.66) / 0.15, 2));
      const trough = -0.34 * Math.exp(-Math.pow((r - 0.45) / 0.13, 2));
      const coreDome = 0.45 * Math.exp(-Math.pow(r / 0.28, 2));
      const ripple =
        0.12 *
        Math.sin(u * 12.0 + v * 5.0) *
        Math.cos(v * 10.2 - u * 3.8) *
        Math.exp(-Math.pow((r - 0.62) / 0.3, 2));
      return (ring + trough + coreDome + ripple) * edgeWindow;
    };

    const img = ctx.createImageData(S, S);
    const eps = 1 / S;
    for (let y = 0; y < S; y += 1) {
      const v = (y + 0.5) / S;
      for (let x = 0; x < S; x += 1) {
        const u = (x + 0.5) / S;
        const dhdu = (heightAt(u + eps, v) - heightAt(u - eps, v)) / (2 * eps);
        const dhdv = (heightAt(u, v + eps) - heightAt(u, v - eps)) / (2 * eps);
        const nx = Math.tanh(dhdu * 0.22);
        const ny = Math.tanh(dhdv * 0.22);
        const idx = (y * S + x) * 4;
        img.data[idx] = Math.max(0, Math.min(255, Math.round(128 + nx * 124)));
        img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + ny * 124)));
        img.data[idx + 2] = 128;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    cachedLensMapUrl = cv.toDataURL('image/png');
    return cachedLensMapUrl;
  } catch {
    cachedLensMapUrl = '';
    return '';
  }
}

const VERTEX_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SRC = `
precision highp float;

varying vec2 vUv;

uniform vec2 uRes;
uniform float uRadius;
uniform float uTime;
uniform vec3 uAccent;
uniform vec2 uPointer;
uniform float uHover;
uniform float uReveal;
uniform float uOriginX;
uniform float uOriginY;
uniform vec3 uWave;
uniform vec3 uWave2;
uniform float uDark;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += amp * noise(p);
    p = rot * p * 2.04 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return v;
}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Dimensionless single-peak meniscus wave: strict 1:1 crest, never splits into double rings
vec2 evalMeniscusWave(float dist, float rad, float spread, float perturb, float lightAlign) {
  float u = ((dist + perturb) - rad) / max(spread, 1.0);
  float w = u > 0.0 ? 0.56 : 1.18;
  float env = exp(-(u * u) / (w * w));
  float crestCore = exp(-(u * u) / (0.36 * 0.36));
  float specDir = 0.62 + 0.38 * lightAlign;
  float body = (env * 0.34 + crestCore * 0.86) * specDir;
  float slopeDisp = clamp(-u * 1.65, -1.5, 1.5) * env * (0.78 + 0.22 * lightAlign);
  return vec2(body, slopeDisp);
}

// Single-click fluid shockwave + 4-wall mirror-image 1:1 weakened rebound + rim caustic excitation
vec4 evalFluidRipple(vec3 wave, vec2 px, vec2 res, float edgeDist, float causticWave) {
  if (wave.z >= 0.999) return vec4(0.0);

  float t = clamp(wave.z, 0.0, 1.0);
  float invT = max(1.0 - t, 0.0001);
  vec2 origin = wave.xy * res;
  vec2 lightDir = normalize(vec2(-0.55, -0.83));

  float easeT = 1.0 - pow(invT, 1.65);
  float maxR = length(res) * 1.18;
  float rad = maxR * easeT;

  float spread = mix(8.5, 22.0, easeT);
  float perturb = (causticWave - 0.5) * mix(2.2, 8.5, easeT);

  vec2 dVec = px - origin;
  float wDist = length(dVec);
  vec2 dirP = dVec / max(wDist, 0.001);
  float birthFade = smoothstep(0.0, 0.065, t);
  float primaryFade = birthFade * pow(invT, 1.48);
  vec2 primary = evalMeniscusWave(wDist, rad, spread, perturb, dot(dirP, lightDir)) * primaryFade;

  // 4-wall physical mirror-image reflections
  vec2 vL = px - vec2(-origin.x, origin.y);
  vec2 vR = px - vec2(2.0 * res.x - origin.x, origin.y);
  vec2 vT = px - vec2(origin.x, -origin.y);
  vec2 vB = px - vec2(origin.x, 2.0 * res.y - origin.y);

  float dL = length(vL);
  float dR = length(vR);
  float dT = length(vT);
  float dB = length(vB);

  float rebSpread = spread * 1.24;
  float rebPerturb = -perturb * 0.78;
  float rebFade = smoothstep(0.035, 0.15, t) * pow(invT, 1.15) * 0.46;

  vec2 rL = evalMeniscusWave(dL, rad, rebSpread, rebPerturb, dot(vL / max(dL, 0.001), lightDir));
  vec2 rR = evalMeniscusWave(dR, rad, rebSpread, rebPerturb, dot(vR / max(dR, 0.001), lightDir));
  vec2 rT = evalMeniscusWave(dT, rad, rebSpread, rebPerturb, dot(vT / max(dT, 0.001), lightDir));
  vec2 rB = evalMeniscusWave(dB, rad, rebSpread, rebPerturb, dot(vB / max(dB, 0.001), lightDir));
  vec2 rebound = (rL + rR + rT + rB) * rebFade;

  float rimSharp = exp(-edgeDist / 8.5);
  float rimSoft = exp(-edgeDist / 24.0);
  float edgeExcite = clamp((primary.x * 1.25 + rebound.x * 1.55) * (rimSharp * 0.72 + rimSoft * 0.42), 0.0, 1.45);

  float tapEnv = sin(clamp(t / 0.22, 0.0, 1.0) * 3.14159265) * step(t, 0.22);
  float tapDimple = exp(-wDist / 18.0) * tapEnv * 0.28;

  return vec4(primary.x + rebound.x, primary.y + rebound.y * 0.75, edgeExcite, tapDimple);
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 px = uv * uRes;
  vec2 halfRes = uRes * 0.5;
  vec2 p = px - halfRes;
  float r = min(uRadius, min(halfRes.x, halfRes.y) - 1.0);

  float d = sdRoundedBox(p, halfRes - vec2(1.0), r);
  float insideMask = 1.0 - smoothstep(-0.8, 0.8, d);
  if (insideMask <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float edgeDist = max(0.0, -d);

  vec2 flowUv = uv * vec2(3.4, 2.6);
  float n1 = fbm(flowUv + vec2(uTime * 0.22, -uTime * 0.16));
  float n2 = fbm(flowUv * 1.65 - vec2(uTime * 0.18, uTime * 0.24) + vec2(n1 * 1.3));
  float causticWave = clamp(n1 * 0.55 + n2 * 0.65, 0.0, 1.0);

  vec4 rip1 = evalFluidRipple(uWave, px, uRes, edgeDist, causticWave);
  vec4 rip2 = evalFluidRipple(uWave2, px, uRes, edgeDist, causticWave);
  float rippleCrest = clamp(rip1.x + rip2.x, 0.0, 1.25);
  float rippleSlope = clamp(rip1.y + rip2.y, -1.0, 1.0);
  float edgeRipple = clamp(rip1.z + rip2.z, 0.0, 1.4);
  float tapGlow = clamp(rip1.w + rip2.w, 0.0, 0.45);

  float revealSurge = uReveal < 0.999
    ? sin(clamp(uReveal, 0.0, 1.0) * 3.14159265)
    : 0.0;

  float rimThickness = mix(5.0, 16.0, pow(max(causticWave, 0.0001), 1.15)) + edgeRipple * 12.0 + revealSurge * 22.0;
  float innerGlow = exp(-edgeDist / rimThickness);
  float liquidBody = pow(max(innerGlow, 0.0001), 1.75) * (0.28 + 0.48 * causticWave + edgeRipple * 0.55 + revealSurge * 0.65);

  float razorRim = exp(-edgeDist * 1.05);
  vec2 normDir = normalize(p + vec2(0.0001));
  float cornerAccent = smoothstep(-0.15, 0.95, abs(normDir.x * normDir.y) * 2.2 + max(0.0, -normDir.y) * 0.65);

  vec2 ptrPx = uPointer * uRes;
  float ptrDist = length(px - ptrPx);
  float ptrSpec = exp(-ptrDist / max(uRes.x * 0.28, 70.0)) * (0.35 + 0.65 * uHover);

  float revealClip = 1.0;
  float crescent = 0.0;
  float crescentRidge = 0.0;
  float crescentWarm = 0.0;
  float leftLaunch = 0.0;
  if (uReveal < 0.999) {
    float isTop = step(uOriginY, 0.2);
    float isBottom = step(0.8, uOriginY);
    float isVertical = max(isTop, isBottom);
    float isRight = step(0.5, uOriginX) * (1.0 - isVertical);
    float env = sin(clamp(uReveal, 0.0, 1.0) * 3.14159265);

    // Sync the curved C-arc wavefront directly to the advancing clip-path edge (uReveal)
    // Supports all 4 sweep directions: left->right, right->left, top->bottom, bottom->top!
    float axisPos = isTop > 0.5
      ? uv.y
      : (isBottom > 0.5
        ? (1.0 - uv.y)
        : (isRight > 0.5 ? (1.0 - uv.x) : uv.x));
    float crossPos = isVertical > 0.5 ? (uv.x - 0.5) : (uv.y - 0.5);
    float arcFront = uReveal - (crossPos * crossPos) * 0.14;

    revealClip = 1.0 - smoothstep(arcFront - 0.04, arcFront + 0.02, axisPos);

    // Broad glowing pale-blue curtain + crisp white-blue leading ridge just inside the advancing edge
    float dC = (axisPos - (arcFront - 0.032)) / 0.058;
    float dR = (axisPos - (arcFront - 0.014)) / 0.022;
    float dW = (axisPos - (arcFront - 0.075)) / 0.042;
    crescent = exp(-(dC * dC)) * env;
    crescentRidge = exp(-(dR * dR)) * env;
    crescentWarm = exp(-(dW * dW)) * env;

    float dCross = crossPos / 0.44;
    leftLaunch = exp(-axisPos * 14.0) * exp(-(dCross * dCross)) * pow(max(1.0 - uReveal, 0.0001), 1.2) * 0.45;
  }

  // Theme-adapted palette: deep sapphire/ice-cyan on dark obsidian; crisp sky-sapphire/prism on light glass
  vec3 sapphire  = mix(vec3(0.14, 0.48, 0.95), uAccent, 0.45);
  vec3 iceCyan   = mix(vec3(0.08, 0.68, 0.96), vec3(0.46, 0.84, 1.0), uDark);
  vec3 milkyBlue = mix(vec3(0.28, 0.72, 0.98), vec3(0.62, 0.84, 0.98), uDark);
  vec3 warmDisp  = vec3(1.0, 0.66, 0.40);
  vec3 whiteHot  = vec3(0.96, 0.99, 1.0);

  vec3 col = vec3(0.0);
  col += sapphire * liquidBody * mix(0.18, 0.34, uDark) * revealClip;
  col += iceCyan  * pow(max(innerGlow, 0.0001), 3.4) * (0.12 + 0.18 * causticWave + edgeRipple * 0.45) * revealClip;
  float dispEdge = exp(-abs(edgeDist - 2.6) * 0.9) * (0.14 + 0.32 * ptrSpec + edgeRipple * 0.78) * revealClip;
  col += mix(iceCyan, warmDisp, smoothstep(-0.3, 0.8, normDir.x + normDir.y)) * dispEdge * mix(0.24, 0.28, uDark);
  col += mix(iceCyan, whiteHot, 0.72 + 0.24 * cornerAccent) * razorRim * (0.36 + 0.32 * cornerAccent + 0.28 * ptrSpec + edgeRipple * 0.72) * revealClip;
  col += mix(sapphire, iceCyan, 0.5) * ptrSpec * (0.08 + 0.18 * innerGlow) * revealClip;

  // Pale ice-blue advancing wavefront curtain (rides along the advancing edge and fades to 0 at uReveal=1)
  vec3 paleBlue = mix(vec3(0.36, 0.78, 1.0), vec3(0.52, 0.86, 1.0), uDark);
  col += paleBlue * crescent * 0.92;
  col += mix(paleBlue, whiteHot, 0.68) * crescentRidge * 1.05;
  col += warmDisp * crescentWarm * 0.14;
  col += mix(sapphire, paleBlue, 0.6) * leftLaunch * 0.55;

  col += mix(milkyBlue, whiteHot, 0.48) * rippleCrest * 0.32 * revealClip;
  col += iceCyan  * max(0.0, rippleSlope) * 0.18 * revealClip;
  col += warmDisp * max(0.0, -rippleSlope) * 0.12 * revealClip;
  col += mix(iceCyan, whiteHot, 0.55) * tapGlow * 0.38 * revealClip;

  float revealEdgeGlow = exp(-edgeDist / (10.0 + 16.0 * causticWave)) * revealSurge * revealClip;
  float revealRimHot = exp(-edgeDist / 3.0) * revealSurge * revealClip;
  col += paleBlue * revealEdgeGlow * mix(0.45, 0.65, uDark);
  col += mix(paleBlue, whiteHot, 0.58) * revealRimHot * 0.72;

  float lightAlphaScale = mix(0.42, 0.88, uDark);
  float baseAlpha = (liquidBody * 0.22 + razorRim * 0.72 + ptrSpec * 0.09) * revealClip;
  float wavefrontAlpha = crescent * 0.76 + crescentRidge * 0.88 + revealEdgeGlow * 0.36 + revealRimHot * 0.52;
  float alpha = clamp(
    (baseAlpha
      + leftLaunch * 0.45
      + (rippleCrest * 0.34 + edgeRipple * 0.26 + tapGlow * 0.26) * revealClip) * lightAlphaScale
      + wavefrontAlpha * mix(0.86, 1.0, uDark),
    0.0,
    0.96
  ) * insideMask;

  gl_FragColor = vec4(col, alpha);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  src: string
): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function getEngine(): SharedTactileEngineState | null {
  if (engine && !engine.gl.isContextLost()) return engine;
  if (initAttempted && !engine) return null;
  initAttempted = true;
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 240;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
    if (!vs || !fs) return null;

    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.useProgram(program);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uniformNames = [
      'uRes',
      'uRadius',
      'uTime',
      'uAccent',
      'uPointer',
      'uHover',
      'uReveal',
      'uOriginX',
      'uOriginY',
      'uWave',
      'uWave2',
      'uDark',
    ];
    const uniforms: Record<string, WebGLUniformLocation | null> = {};
    uniformNames.forEach((name) => {
      uniforms[name] = gl.getUniformLocation(program, name);
    });

    engine = { canvas, gl, program, uniforms };
    return engine;
  } catch {
    return null;
  }
}

export function renderTactileGlassFrame(
  targetCanvas: HTMLCanvasElement,
  params: TactileGlassRenderParams
): boolean {
  const eng = getEngine();
  if (!eng) return false;

  const w = Math.max(64, Math.min(512, Math.round(params.width)));
  const h = Math.max(48, Math.min(512, Math.round(params.height)));

  if (eng.canvas.width !== w || eng.canvas.height !== h) {
    eng.canvas.width = w;
    eng.canvas.height = h;
  }
  if (targetCanvas.width !== w || targetCanvas.height !== h) {
    targetCanvas.width = w;
    targetCanvas.height = h;
  }

  const { gl, program, uniforms } = eng;
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);

  gl.uniform2f(uniforms.uRes, w, h);
  gl.uniform1f(uniforms.uRadius, params.radius);
  gl.uniform1f(uniforms.uTime, params.time);
  gl.uniform3f(
    uniforms.uAccent,
    params.accentRgb[0] / 255,
    params.accentRgb[1] / 255,
    params.accentRgb[2] / 255
  );
  gl.uniform2f(uniforms.uPointer, params.pointerX, params.pointerY);
  gl.uniform1f(uniforms.uHover, params.hoverMix);
  gl.uniform1f(uniforms.uReveal, params.reveal);
  gl.uniform1f(uniforms.uOriginX, params.originX);
  gl.uniform1f(uniforms.uOriginY, params.originY ?? 0.5);
  gl.uniform3f(uniforms.uWave, params.waveX, params.waveY, params.waveProgress);
  gl.uniform3f(
    uniforms.uWave2,
    params.wave2X ?? 0.5,
    params.wave2Y ?? 0.5,
    params.wave2Progress ?? 1
  );
  gl.uniform1f(uniforms.uDark, params.isDark ? 1.0 : 0.0);

  gl.drawArrays(gl.TRIANGLES, 0, 6);

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return false;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(eng.canvas, 0, 0, w, h);
  return true;
}
