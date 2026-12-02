import {
  FULLSCREEN_VERT,
  GAUSSIAN_BLUR_FRAG,
  LIQUID_GLASS_FRAG,
  QUAD_VERT,
  SCENE_BACKDROP_FRAG,
  TEX_BLIT_FRAG,
  TRACK_RECESS_FRAG,
} from './shaders';

export type Vec4 = [number, number, number, number];
export type Vec2 = [number, number];

// Global WebGL2 liquid glass clarity (0 = frosted/dense, 50 = default balanced, 100 = ultra crystal clear)
let globalGlassClarity = 50;
const glassClarityListeners = new Set<() => void>();

export function setWebGLGlassClarity(clarity: number) {
  const clamped = Math.max(0, Math.min(100, Math.round(clarity)));
  if (globalGlassClarity === clamped) return;
  globalGlassClarity = clamped;
  for (const listener of glassClarityListeners) {
    listener();
  }
}

export function subscribeWebGLGlassClarity(listener: () => void): () => void {
  glassClarityListeners.add(listener);
  return () => {
    glassClarityListeners.delete(listener);
  };
}

function getGlassClarityScales(): { surfaceAlphaScale: number; blurScale: number } {
  const t = globalGlassClarity / 100;
  // Piecewise linear around 50% so clarity = 50 yields exact 1.0 (default tuning)
  const surfaceAlphaScale =
    t <= 0.5
      ? 1.85 - (t / 0.5) * 0.85
      : 1.0 - ((t - 0.5) / 0.5) * 0.85;
  const blurScale =
    t <= 0.5
      ? 1.75 - (t / 0.5) * 0.75
      : 1.0 - ((t - 0.5) / 0.5) * 0.75;
  return { surfaceAlphaScale, blurScale };
}

export interface GlassDrawParams {
  /** Element center in band-local CSS pixels */
  centerCss: Vec2;
  /** Element unscaled size (w, h) in CSS pixels */
  sizeCss: Vec2;
  /** Spring scale (scaleX, scaleY) */
  scale: Vec2;
  /** Clockwise rotation in radians */
  rotation: number;
  /** Corner radii (TL, TR, BR, BL) in CSS pixels */
  cornerRadiiCss: Vec4;
  /** Backdrop magnification scale (1.0 default) */
  backdropScale?: number;
  /** Backdrop offset in CSS px */
  backdropOffsetCss?: Vec2;
  /** Convex lens refraction edge thickness in CSS px */
  refractionHeightCss: number;
  /** Convex lens refraction strength in CSS px (positive; negated in shader) */
  refractionAmountCss: number;
  /** Radial depth effect 0..1 */
  depthEffect: number;
  /** 7-band corner chromatic aberration 0..1 */
  chromaticAberration: number;
  /** Rec.709 color controls */
  brightness: number;
  contrast: number;
  saturation: number;
  /** W3C BlendMode.Hue + alpha tint (a = 0 disables) */
  tintColor: Vec4;
  /** SrcOver surface fill */
  surfaceColor: Vec4;
  /** 0=None, 1=Default(Plus), 2=Ambient(SrcOver), 3=Plain(Plus) */
  highlightType: 0 | 1 | 2 | 3;
  highlightColor: Vec4;
  highlightWidthCss: number;
  highlightBlurCss: number;
  highlightAngle: number;
  highlightFalloff: number;
  highlightAlpha: number;
  /** Outer shadow (hollowed inside glass) */
  shadowColor: Vec4;
  shadowRadiusCss: number;
  shadowOffsetCss: Vec2;
  /** Top crescent inner shadow */
  innerShadowColor: Vec4;
  innerShadowRadiusCss: number;
  innerShadowOffsetCss: Vec2;
  /** Interactive press radial glow */
  pressProgress: number;
  /** Normalized press point [0..1, 0..1] within element */
  pressNormPos: Vec2;
}

export interface TabSlotIconSpec {
  svg: SVGSVGElement;
  /** Icon center X/Y and size in track-local CSS px */
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TabLabelsSpec {
  labels: string[];
  /** Band-local CSS rect of the tab track */
  trackRectCss: { left: number; top: number; width: number; height: number };
  fontFamily: string;
  fontSizePx: number;
  isDark: boolean;
  hoveredIndex: number;
  activeIndex: number;
  /** Optional per-label CSS X centers relative to trackRectCss.left (supports variable-width slots) */
  slotCentersCss?: number[];
  /** Optional per-slot Lucide/vector SVG icons to rasterize alongside text for full optical refraction */
  slotIcons?: (TabSlotIconSpec | null)[];
  /** Optional accent palette overrides for non-sky segmented controls */
  accentLightColor?: string;
  accentLightTopColor?: string;
  accentDarkColor?: string;
  accentDarkGlow?: string;
}

export interface NavbarRenderFrame {
  dpr: number;
  bandOriginCss: Vec2;
  bandSizeCss: Vec2;
  viewportSizeCss: Vec2;
  rootFontSizePx: number;
  isDark: boolean;
  isTerminal: boolean;
  timeSec: number;
  weatherCanvas: HTMLCanvasElement | null;
  /** Skip weather texImage2D upload when false (reuses last uploaded weatherTex) */
  weatherDirty?: boolean;
  scrollProxyCanvas: HTMLCanvasElement | null;
  hasScrollProxy: boolean;
  /** Skip scroll proxy texImage2D upload when false (reuses last uploaded scrollProxyTex) */
  scrollProxyDirty?: boolean;
  /** Outer navbar capsule (Layer-1) */
  outerBlurCss: number;
  outerGlass: GlassDrawParams;
  /** Optional nested tab track & floating refractive capsule (Layer-2) */
  tabs?: {
    trackRectCss: { left: number; top: number; width: number; height: number };
    trackRadiusCss: number;
    trackFill: Vec4;
    trackBorder: Vec4;
    capsuleGlass: GlassDrawParams;
    capsuleBlurCss: number;
  };
  /** Nested right-side LiquidButtons (Layer-2) */
  buttons: GlassDrawParams[];
  /** Optional blur radius for Layer-2 buttons backdrop (0 = sharp Layer-1) */
  buttonBackdropBlurCss?: number;
}

interface FboTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string
): WebGLProgram {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    throw new Error('Failed to create WebGL program');
  }
  gl.attachShader(prog, vert);
  gl.attachShader(prog, frag);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${info}`);
  }
  return prog;
}

function createTexture(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  filter: number
): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error('Failed to create WebGL texture');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    Math.max(1, width),
    Math.max(1, height),
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null
  );
  return tex;
}

function createFboTarget(
  gl: WebGL2RenderingContext,
  width: number,
  height: number
): FboTarget {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const tex = createTexture(gl, w, h, gl.LINEAR);
  const fbo = gl.createFramebuffer();
  if (!fbo) {
    gl.deleteTexture(tex);
    throw new Error('Failed to create WebGL framebuffer');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    tex,
    0
  );
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, width: w, height: h };
}

function destroyFboTarget(gl: WebGL2RenderingContext, target: FboTarget | null) {
  if (!target) return;
  gl.deleteFramebuffer(target.fbo);
  gl.deleteTexture(target.tex);
}

/**
 * Self-contained WebGL2 Liquid Glass renderer for the sticky Navbar.
 * Implements the layered FBO graph from .agents/skills/webgl-liquid-glass:
 *   sceneFBO -> blurPool (2-pass separable Gaussian) -> layer1FBO & tabsAccentFBO -> Screen (Layer-2)
 */
export class NavbarLiquidGlassEngine {
  readonly gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;
  private quadVbo: WebGLBuffer;

  private sceneProg: WebGLProgram;
  private blurProg: WebGLProgram;
  private glassProg: WebGLProgram;
  private texBlitProg: WebGLProgram;
  private recessProg: WebGLProgram;

  private sceneLocs: Record<string, WebGLUniformLocation | null>;
  private blurLocs: Record<string, WebGLUniformLocation | null>;
  private glassLocs: Record<string, WebGLUniformLocation | null>;
  private blitLocs: Record<string, WebGLUniformLocation | null>;
  private recessLocs: Record<string, WebGLUniformLocation | null>;

  private widthPx = 0;
  private heightPx = 0;

  private sceneFbo: FboTarget | null = null;
  private layer1Fbo: FboTarget | null = null;
  private tabsAccentFbo: FboTarget | null = null;
  // Separate blur ping-pong targets per resolution tier (full / half / quarter)
  private blurTiers = new Map<string, { temp: FboTarget; out: FboTarget }>();

  private weatherTex: WebGLTexture;
  private scrollProxyTex: WebGLTexture;
  private tabNormalTex: WebGLTexture;
  private tabAccentTex: WebGLTexture;

  private tabNormalCanvas: HTMLCanvasElement;
  private tabAccentCanvas: HTMLCanvasElement;
  private tabLabelsKey = '';
  private hasTabTextures = false;

  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 not supported');
    }
    this.gl = gl;

    // Shared unit quad VAO: triangle strip (-1,-1), (1,-1), (-1,1), (1,1)
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) throw new Error('Failed to create VAO/VBO');
    this.vao = vao;
    this.quadVbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.sceneProg = createProgram(gl, FULLSCREEN_VERT, SCENE_BACKDROP_FRAG);
    this.blurProg = createProgram(gl, FULLSCREEN_VERT, GAUSSIAN_BLUR_FRAG);
    this.glassProg = createProgram(gl, QUAD_VERT, LIQUID_GLASS_FRAG);
    this.texBlitProg = createProgram(gl, QUAD_VERT, TEX_BLIT_FRAG);
    this.recessProg = createProgram(gl, QUAD_VERT, TRACK_RECESS_FRAG);

    this.sceneLocs = this.collectUniforms(this.sceneProg, [
      'uBandOrigin',
      'uBandSize',
      'uViewportSize',
      'uRootFontSize',
      'uDark',
      'uTerminal',
      'uTime',
      'uHasWeather',
      'uWeatherTex',
      'uHasScrollProxy',
      'uScrollProxyTex',
    ]);

    this.blurLocs = this.collectUniforms(this.blurProg, [
      'uSource',
      'uDirection',
      'uSigma',
    ]);

    this.glassLocs = this.collectUniforms(this.glassProg, [
      'uResolution',
      'uCenter',
      'uSize',
      'uScale',
      'uRotation',
      'uExpand',
      'uBackdrop',
      'uCornerRadii',
      'uBackdropScale',
      'uBackdropOffset',
      'uRefractionHeight',
      'uRefractionAmount',
      'uDepthEffect',
      'uChromaticAberration',
      'uBrightness',
      'uContrast',
      'uSaturation',
      'uTintColor',
      'uSurfaceColor',
      'uHighlightType',
      'uHighlightColor',
      'uHighlightWidth',
      'uHighlightBlur',
      'uHighlightAngle',
      'uHighlightFalloff',
      'uHighlightAlpha',
      'uShadowColor',
      'uShadowRadius',
      'uShadowOffset',
      'uInnerShadowColor',
      'uInnerShadowRadius',
      'uInnerShadowOffset',
      'uPressProgress',
      'uPressPos',
    ]);

    this.blitLocs = this.collectUniforms(this.texBlitProg, [
      'uResolution',
      'uCenter',
      'uSize',
      'uScale',
      'uRotation',
      'uExpand',
      'uTex',
      'uOpacity',
    ]);

    this.recessLocs = this.collectUniforms(this.recessProg, [
      'uResolution',
      'uCenter',
      'uSize',
      'uScale',
      'uRotation',
      'uExpand',
      'uCornerRadii',
      'uFillColor',
      'uBorderColor',
      'uBorderWidth',
    ]);

    this.weatherTex = createTexture(gl, 2, 2, gl.NEAREST);
    this.scrollProxyTex = createTexture(gl, 2, 2, gl.LINEAR);
    this.tabNormalTex = createTexture(gl, 2, 2, gl.LINEAR);
    this.tabAccentTex = createTexture(gl, 2, 2, gl.LINEAR);

    this.tabNormalCanvas = document.createElement('canvas');
    this.tabAccentCanvas = document.createElement('canvas');
  }

  private collectUniforms(
    prog: WebGLProgram,
    names: string[]
  ): Record<string, WebGLUniformLocation | null> {
    const map: Record<string, WebGLUniformLocation | null> = {};
    for (const name of names) {
      map[name] = this.gl.getUniformLocation(prog, name);
    }
    return map;
  }

  private ensureSize(widthPx: number, heightPx: number) {
    const w = Math.max(2, Math.round(widthPx));
    const h = Math.max(2, Math.round(heightPx));
    if (w === this.widthPx && h === this.heightPx && this.sceneFbo) return;

    const gl = this.gl;
    if (gl.canvas.width !== w || gl.canvas.height !== h) {
      gl.canvas.width = w;
      gl.canvas.height = h;
    }

    destroyFboTarget(gl, this.sceneFbo);
    destroyFboTarget(gl, this.layer1Fbo);
    destroyFboTarget(gl, this.tabsAccentFbo);
    for (const pair of this.blurTiers.values()) {
      destroyFboTarget(gl, pair.temp);
      destroyFboTarget(gl, pair.out);
    }
    this.blurTiers.clear();

    this.widthPx = w;
    this.heightPx = h;
    this.sceneFbo = createFboTarget(gl, w, h);
    this.layer1Fbo = createFboTarget(gl, w, h);
    this.tabsAccentFbo = createFboTarget(gl, w, h);
  }

  /**
   * Dirty-flagged HiDPI 2D canvas rasterization of the 4 tab labels:
   * - Normal canvas -> composited onto Screen & layer1FBO
   * - Accent canvas (vibrant sky-cyan + slightly magnified bold) -> composited onto tabsAccentFBO
   *   so the Layer-2 Tab Floating Capsule physically refracts, magnifies & color-shifts the labels!
   */
  syncTabLabels(spec: TabLabelsSpec, dpr: number) {
    const wPx = Math.max(2, Math.round(spec.trackRectCss.width * dpr));
    const hPx = Math.max(2, Math.round(spec.trackRectCss.height * dpr));
    const key = [
      wPx,
      hPx,
      dpr.toFixed(2),
      spec.fontFamily,
      spec.fontSizePx.toFixed(1),
      spec.isDark ? '1' : '0',
      spec.hoveredIndex,
      spec.labels.join('|'),
      spec.slotCentersCss ? spec.slotCentersCss.map((v) => v.toFixed(1)).join(',') : '',
      spec.slotIcons
        ? spec.slotIcons
            .map((ic) => (ic ? `${ic.left.toFixed(1)},${ic.top.toFixed(1)},${ic.width.toFixed(1)}` : ''))
            .join('|')
        : '',
      spec.accentLightColor ?? '',
      spec.accentDarkColor ?? '',
    ].join(':');

    if (key === this.tabLabelsKey && this.hasTabTextures) return;
    this.tabLabelsKey = key;

    const strokeSvgShapes = (
      ctx: CanvasRenderingContext2D,
      icon: TabSlotIconSpec,
      scaleBoost: number,
      strokeColor: string,
      strokeWidth: number,
      shadowColor: string,
      shadowBlur: number
    ) => {
      const vb = icon.svg.viewBox?.baseVal;
      const vbW = vb && vb.width > 0 ? vb.width : 24;
      const vbH = vb && vb.height > 0 ? vb.height : 24;
      const cx = icon.left + icon.width * 0.5;
      const cy = icon.top + icon.height * 0.5;
      const sx = (icon.width * scaleBoost) / vbW;
      const sy = (icon.height * scaleBoost) / vbH;

      ctx.save();
      ctx.translate(cx - (vbW * sx) * 0.5, cy - (vbH * sy) * 0.5);
      ctx.scale(sx, sy);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = shadowBlur;

      const shapes = icon.svg.querySelectorAll('path, line, rect, circle, polyline, polygon');
      shapes.forEach((node) => {
        const tag = node.tagName.toLowerCase();
        if (tag === 'path') {
          const d = node.getAttribute('d');
          if (d) ctx.stroke(new Path2D(d));
        } else if (tag === 'line') {
          const x1 = parseFloat(node.getAttribute('x1') ?? '0');
          const y1 = parseFloat(node.getAttribute('y1') ?? '0');
          const x2 = parseFloat(node.getAttribute('x2') ?? '0');
          const y2 = parseFloat(node.getAttribute('y2') ?? '0');
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        } else if (tag === 'rect') {
          const x = parseFloat(node.getAttribute('x') ?? '0');
          const y = parseFloat(node.getAttribute('y') ?? '0');
          const w = parseFloat(node.getAttribute('width') ?? '0');
          const h = parseFloat(node.getAttribute('height') ?? '0');
          const rx = parseFloat(node.getAttribute('rx') ?? '0');
          ctx.beginPath();
          if (rx > 0 && typeof ctx.roundRect === 'function') {
            ctx.roundRect(x, y, w, h, rx);
          } else {
            ctx.rect(x, y, w, h);
          }
          ctx.stroke();
        } else if (tag === 'circle') {
          const x = parseFloat(node.getAttribute('cx') ?? '0');
          const y = parseFloat(node.getAttribute('cy') ?? '0');
          const r = parseFloat(node.getAttribute('r') ?? '0');
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (tag === 'polyline' || tag === 'polygon') {
          const pts = (node.getAttribute('points') ?? '')
            .trim()
            .split(/[\s,]+/)
            .map(Number);
          if (pts.length >= 4) {
            ctx.beginPath();
            ctx.moveTo(pts[0], pts[1]);
            for (let p = 2; p + 1 < pts.length; p += 2) {
              ctx.lineTo(pts[p], pts[p + 1]);
            }
            if (tag === 'polygon') ctx.closePath();
            ctx.stroke();
          }
        }
      });
      ctx.restore();
    };

    const drawLabels = (
      canvas: HTMLCanvasElement,
      accent: boolean
    ) => {
      canvas.width = wPx;
      canvas.height = hPx;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, wPx, hPx);
      ctx.scale(dpr, dpr);

      const count = spec.labels.length;
      const slotW = spec.trackRectCss.width / Math.max(1, count);
      const centerY = spec.trackRectCss.height * 0.5;
      const fontSize = accent ? spec.fontSizePx * 1.14 : spec.fontSizePx;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < count; i++) {
        const label = spec.labels[i];
        const icon = spec.slotIcons?.[i] ?? null;
        const cx =
          spec.slotCentersCss && Number.isFinite(spec.slotCentersCss[i])
            ? spec.slotCentersCss[i]
            : slotW * (i + 0.5);

        if (icon) {
          if (accent) {
            if (spec.isDark) {
              strokeSvgShapes(
                ctx,
                icon,
                1.12,
                '#ffffff',
                2.4,
                spec.accentDarkGlow ?? 'rgba(56, 189, 248, 0.92)',
                10
              );
              strokeSvgShapes(
                ctx,
                icon,
                1.12,
                spec.accentDarkColor ?? '#e0f2fe',
                2.25,
                spec.accentDarkGlow ?? 'rgba(125, 211, 252, 0.65)',
                3
              );
            } else {
              strokeSvgShapes(
                ctx,
                icon,
                1.12,
                spec.accentLightColor ?? '#0284c7',
                2.45,
                'rgba(255, 255, 255, 0.92)',
                6
              );
              strokeSvgShapes(
                ctx,
                icon,
                1.12,
                spec.accentLightTopColor ?? spec.accentLightColor ?? '#0369a1',
                2.3,
                'rgba(2, 132, 199, 0.25)',
                4
              );
            }
          } else {
            const isHover = i === spec.hoveredIndex;
            strokeSvgShapes(
              ctx,
              icon,
              1.0,
              spec.isDark
                ? isHover
                  ? '#ffffff'
                  : '#e2e8f0'
                : isHover
                  ? '#0f172a'
                  : '#334155',
              isHover ? 2.2 : 2.0,
              spec.isDark ? 'rgba(2, 6, 23, 0.72)' : 'rgba(255, 255, 255, 0.85)',
              4
            );
          }
        }

        if (!label) continue;
        if (accent) {
          ctx.font = `800 ${fontSize}px ${spec.fontFamily}`;
          if (spec.isDark) {
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = spec.accentDarkGlow ?? 'rgba(56, 189, 248, 0.92)';
            ctx.shadowBlur = 10;
            ctx.fillText(label, cx, centerY + 0.5);
            // Crisp top pass for razor-sharp glowing glyphs
            ctx.shadowColor = spec.accentDarkGlow ?? 'rgba(125, 211, 252, 0.65)';
            ctx.shadowBlur = 3;
            ctx.fillStyle = spec.accentDarkColor ?? '#e0f2fe';
          } else {
            ctx.fillStyle = spec.accentLightColor ?? '#0284c7';
            ctx.shadowColor = 'rgba(255, 255, 255, 0.92)';
            ctx.shadowBlur = 6;
            ctx.fillText(label, cx, centerY + 0.5);
            // Second pass reinforces deep crisp contrast over clear glass
            ctx.shadowColor = 'rgba(2, 132, 199, 0.25)';
            ctx.shadowBlur = 4;
            ctx.fillStyle = spec.accentLightTopColor ?? spec.accentLightColor ?? '#0369a1';
          }
          ctx.fillText(label, cx, centerY + 0.5);
        } else {
          const isHover = i === spec.hoveredIndex;
          ctx.font = `${isHover ? 700 : 600} ${fontSize}px ${spec.fontFamily}`;
          if (spec.isDark) {
            ctx.fillStyle = isHover ? '#ffffff' : '#e2e8f0';
            ctx.shadowColor = 'rgba(2, 6, 23, 0.72)';
            ctx.shadowBlur = 4;
          } else {
            ctx.fillStyle = isHover ? '#0f172a' : '#334155';
            ctx.shadowColor = 'rgba(255, 255, 255, 0.85)';
            ctx.shadowBlur = 4;
          }
          ctx.fillText(label, cx, centerY + 0.5);
        }
      }
    };

    drawLabels(this.tabNormalCanvas, false);
    drawLabels(this.tabAccentCanvas, true);

    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

    gl.bindTexture(gl.TEXTURE_2D, this.tabNormalTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.tabNormalCanvas
    );

    gl.bindTexture(gl.TEXTURE_2D, this.tabAccentTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.tabAccentCanvas
    );

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this.hasTabTextures = true;
  }

  invalidateTabLabels() {
    this.tabLabelsKey = '';
  }

  private getBlurPair(tierKey: string, scale: number) {
    let pair = this.blurTiers.get(tierKey);
    const w = Math.max(2, Math.round(this.widthPx * scale));
    const h = Math.max(2, Math.round(this.heightPx * scale));
    if (!pair || pair.out.width !== w || pair.out.height !== h) {
      if (pair) {
        destroyFboTarget(this.gl, pair.temp);
        destroyFboTarget(this.gl, pair.out);
      }
      pair = {
        temp: createFboTarget(this.gl, w, h),
        out: createFboTarget(this.gl, w, h),
      };
      this.blurTiers.set(tierKey, pair);
    }
    return pair;
  }

  /**
   * 2-Pass separable Gaussian blur with automatic resolution scaling:
   * - sigma <= 6 px -> full res
   * - 6 < sigma <= 16 px -> half res
   * - sigma > 16 px -> quarter res
   */
  private runSeparableBlur(
    sourceTex: WebGLTexture,
    sigmaPx: number,
    slotPrefix: string
  ): WebGLTexture {
    if (sigmaPx <= 0.25) return sourceTex;

    const scale = sigmaPx > 16 ? 0.25 : sigmaPx > 6 ? 0.5 : 1.0;
    const tierKey = `${slotPrefix}:${scale}`;
    const pair = this.getBlurPair(tierKey, scale);
    const scaledSigma = sigmaPx * scale;

    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.useProgram(this.blurProg);
    gl.bindVertexArray(this.vao);
    gl.uniform1i(this.blurLocs.uSource, 0);
    gl.uniform1f(this.blurLocs.uSigma, scaledSigma);

    // Pass 1: Horizontal
    gl.bindFramebuffer(gl.FRAMEBUFFER, pair.temp.fbo);
    gl.viewport(0, 0, pair.temp.width, pair.temp.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTex);
    gl.uniform2f(this.blurLocs.uDirection, 1 / pair.temp.width, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Pass 2: Vertical
    gl.bindFramebuffer(gl.FRAMEBUFFER, pair.out.fbo);
    gl.viewport(0, 0, pair.out.width, pair.out.height);
    gl.bindTexture(gl.TEXTURE_2D, pair.temp.tex);
    gl.uniform2f(this.blurLocs.uDirection, 0, 1 / pair.out.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    return pair.out.tex;
  }

  private drawGlass(
    targetFbo: WebGLFramebuffer | null,
    backdropTex: WebGLTexture,
    params: GlassDrawParams,
    dpr: number
  ) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    gl.viewport(0, 0, this.widthPx, this.heightPx);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.glassProg);
    gl.bindVertexArray(this.vao);

    const loc = this.glassLocs;
    const cx = params.centerCss[0] * dpr;
    const cy = params.centerCss[1] * dpr;
    const sw = params.sizeCss[0] * dpr;
    const sh = params.sizeCss[1] * dpr;
    const shadowR = params.shadowRadiusCss * dpr;
    const shadowOx = params.shadowOffsetCss[0] * dpr;
    const shadowOy = params.shadowOffsetCss[1] * dpr;
    // Expand quad bounding box so outer shadow + AA edge are never clipped (Checklist #4)
    const expand = shadowR * 2.5 + Math.max(Math.abs(shadowOx), Math.abs(shadowOy)) + 4 * dpr;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, backdropTex);
    gl.uniform1i(loc.uBackdrop, 0);

    gl.uniform2f(loc.uResolution, this.widthPx, this.heightPx);
    gl.uniform2f(loc.uCenter, cx, cy);
    gl.uniform2f(loc.uSize, sw, sh);
    gl.uniform2f(loc.uScale, params.scale[0], params.scale[1]);
    gl.uniform1f(loc.uRotation, params.rotation);
    gl.uniform1f(loc.uExpand, expand);

    gl.uniform4f(
      loc.uCornerRadii,
      params.cornerRadiiCss[0] * dpr,
      params.cornerRadiiCss[1] * dpr,
      params.cornerRadiiCss[2] * dpr,
      params.cornerRadiiCss[3] * dpr
    );

    gl.uniform1f(loc.uBackdropScale, params.backdropScale ?? 1.0);
    gl.uniform2f(
      loc.uBackdropOffset,
      (params.backdropOffsetCss?.[0] ?? 0) * dpr,
      (params.backdropOffsetCss?.[1] ?? 0) * dpr
    );

    gl.uniform1f(loc.uRefractionHeight, params.refractionHeightCss * dpr);
    gl.uniform1f(loc.uRefractionAmount, params.refractionAmountCss * dpr);
    gl.uniform1f(loc.uDepthEffect, params.depthEffect);
    gl.uniform1f(loc.uChromaticAberration, params.chromaticAberration);

    gl.uniform1f(loc.uBrightness, params.brightness);
    gl.uniform1f(loc.uContrast, params.contrast);
    gl.uniform1f(loc.uSaturation, params.saturation);

    const { surfaceAlphaScale } = getGlassClarityScales();
    const scaledSurfaceAlpha = Math.min(
      0.92,
      params.surfaceColor[3] * surfaceAlphaScale
    );
    gl.uniform4fv(loc.uTintColor, params.tintColor);
    gl.uniform4f(
      loc.uSurfaceColor,
      params.surfaceColor[0],
      params.surfaceColor[1],
      params.surfaceColor[2],
      scaledSurfaceAlpha
    );

    gl.uniform1i(loc.uHighlightType, params.highlightType);
    gl.uniform4fv(loc.uHighlightColor, params.highlightColor);
    gl.uniform1f(loc.uHighlightWidth, params.highlightWidthCss * dpr);
    gl.uniform1f(loc.uHighlightBlur, params.highlightBlurCss * dpr);
    gl.uniform1f(loc.uHighlightAngle, params.highlightAngle);
    gl.uniform1f(loc.uHighlightFalloff, params.highlightFalloff);
    gl.uniform1f(loc.uHighlightAlpha, params.highlightAlpha);

    gl.uniform4fv(loc.uShadowColor, params.shadowColor);
    gl.uniform1f(loc.uShadowRadius, shadowR);
    gl.uniform2f(loc.uShadowOffset, shadowOx, shadowOy);

    gl.uniform4fv(loc.uInnerShadowColor, params.innerShadowColor);
    gl.uniform1f(loc.uInnerShadowRadius, params.innerShadowRadiusCss * dpr);
    gl.uniform2f(
      loc.uInnerShadowOffset,
      params.innerShadowOffsetCss[0] * dpr,
      params.innerShadowOffsetCss[1] * dpr
    );

    gl.uniform1f(loc.uPressProgress, params.pressProgress);
    gl.uniform2f(
      loc.uPressPos,
      params.pressNormPos[0] * sw,
      params.pressNormPos[1] * sh
    );

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawTrackRecess(
    targetFbo: WebGLFramebuffer | null,
    rect: { left: number; top: number; width: number; height: number },
    radiusCss: number,
    fill: Vec4,
    border: Vec4,
    dpr: number
  ) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    gl.viewport(0, 0, this.widthPx, this.heightPx);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.recessProg);
    gl.bindVertexArray(this.vao);

    const loc = this.recessLocs;
    const r = radiusCss * dpr;
    gl.uniform2f(loc.uResolution, this.widthPx, this.heightPx);
    gl.uniform2f(
      loc.uCenter,
      (rect.left + rect.width * 0.5) * dpr,
      (rect.top + rect.height * 0.5) * dpr
    );
    gl.uniform2f(loc.uSize, rect.width * dpr, rect.height * dpr);
    gl.uniform2f(loc.uScale, 1, 1);
    gl.uniform1f(loc.uRotation, 0);
    gl.uniform1f(loc.uExpand, 2 * dpr);
    gl.uniform4f(loc.uCornerRadii, r, r, r, r);
    gl.uniform4fv(loc.uFillColor, fill);
    gl.uniform4fv(loc.uBorderColor, border);
    gl.uniform1f(loc.uBorderWidth, Math.max(1, dpr));

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawPremulTextureRect(
    targetFbo: WebGLFramebuffer | null,
    tex: WebGLTexture,
    rect: { left: number; top: number; width: number; height: number },
    dpr: number,
    opacity = 1
  ) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    gl.viewport(0, 0, this.widthPx, this.heightPx);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.texBlitProg);
    gl.bindVertexArray(this.vao);

    const loc = this.blitLocs;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(loc.uTex, 0);
    gl.uniform1f(loc.uOpacity, opacity);
    gl.uniform2f(loc.uResolution, this.widthPx, this.heightPx);
    gl.uniform2f(
      loc.uCenter,
      (rect.left + rect.width * 0.5) * dpr,
      (rect.top + rect.height * 0.5) * dpr
    );
    gl.uniform2f(loc.uSize, rect.width * dpr, rect.height * dpr);
    gl.uniform2f(loc.uScale, 1, 1);
    gl.uniform1f(loc.uRotation, 0);
    gl.uniform1f(loc.uExpand, 0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  render(frame: NavbarRenderFrame) {
    if (this.disposed) return;
    const gl = this.gl;
    if (gl.isContextLost()) return;

    const dpr = frame.dpr;
    const targetW = Math.max(2, Math.round(frame.bandSizeCss[0] * dpr));
    const targetH = Math.max(2, Math.round(frame.bandSizeCss[1] * dpr));
    this.ensureSize(targetW, targetH);

    if (!this.sceneFbo || !this.layer1Fbo || !this.tabsAccentFbo) return;

    // 1) Upload live PixelWeatherBackground canvas only when dirty (avoids synchronous iOS Metal flushes)
    let hasWeather = 0;
    if (
      frame.weatherCanvas &&
      frame.weatherCanvas.width > 0 &&
      frame.weatherCanvas.height > 0
    ) {
      if (frame.weatherDirty !== false) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.bindTexture(gl.TEXTURE_2D, this.weatherTex);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          frame.weatherCanvas
        );
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      }
      hasWeather = 1;
    }

    // 2) Upload scroll proxy canvas only when scroll/DOM capture actually updated it
    let hasProxy = 0;
    if (
      frame.hasScrollProxy &&
      frame.scrollProxyCanvas &&
      frame.scrollProxyCanvas.width > 0 &&
      frame.scrollProxyCanvas.height > 0
    ) {
      if (frame.scrollProxyDirty !== false) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.bindTexture(gl.TEXTURE_2D, this.scrollProxyTex);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          frame.scrollProxyCanvas
        );
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      }
      hasProxy = 1;
    }

    // 3) Render viewport-aligned backdrop into sceneFBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo.fbo);
    gl.viewport(0, 0, this.widthPx, this.heightPx);
    gl.disable(gl.BLEND);
    gl.useProgram(this.sceneProg);
    gl.bindVertexArray(this.vao);

    const sl = this.sceneLocs;
    gl.uniform2f(sl.uBandOrigin, frame.bandOriginCss[0], frame.bandOriginCss[1]);
    gl.uniform2f(sl.uBandSize, frame.bandSizeCss[0], frame.bandSizeCss[1]);
    gl.uniform2f(sl.uViewportSize, frame.viewportSizeCss[0], frame.viewportSizeCss[1]);
    gl.uniform1f(sl.uRootFontSize, frame.rootFontSizePx);
    gl.uniform1f(sl.uDark, frame.isDark ? 1 : 0);
    gl.uniform1f(sl.uTerminal, frame.isTerminal ? 1 : 0);
    gl.uniform1f(sl.uTime, frame.timeSec);
    gl.uniform1f(sl.uHasWeather, hasWeather);
    gl.uniform1f(sl.uHasScrollProxy, hasProxy);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.weatherTex);
    gl.uniform1i(sl.uWeatherTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.scrollProxyTex);
    gl.uniform1i(sl.uScrollProxyTex, 1);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 4) Separable 2-Pass Gaussian blur for the Outer Navbar Glass
    const { blurScale } = getGlassClarityScales();
    const outerBackdropTex = this.runSeparableBlur(
      this.sceneFbo.tex,
      frame.outerBlurCss * blurScale * dpr,
      'outer'
    );

    // Clear transparent Screen framebuffer and draw Outer Glass onto Screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.widthPx, this.heightPx);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.drawGlass(null, outerBackdropTex, frame.outerGlass, dpr);

    // Skip Layer-1 FBO copy entirely for standalone single-element Liquid Glass pills
    const hasLayer2 = Boolean((frame.tabs && this.hasTabTextures) || frame.buttons.length > 0);
    if (!hasLayer2) {
      gl.bindVertexArray(null);
      return;
    }

    // 5) Build opaque layer1FBO (primed with sceneFBO so Layer-2 refraction near outer
    //    edges never samples transparent black!)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneFbo.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.layer1Fbo.fbo);
    gl.blitFramebuffer(
      0,
      0,
      this.widthPx,
      this.heightPx,
      0,
      0,
      this.widthPx,
      this.heightPx,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST
    );
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);

    // Draw Outer Navbar Glass onto layer1FBO
    this.drawGlass(this.layer1Fbo.fbo, outerBackdropTex, frame.outerGlass, dpr);

    // 6) Layer-1 Tab Track + Normal Labels (Screen & layer1FBO) and Accent Labels (tabsAccentFBO)
    if (frame.tabs && this.hasTabTextures) {
      const { trackRectCss, trackRadiusCss, trackFill, trackBorder } = frame.tabs;

      // Subtle recessed glass trough on both layer1FBO and Screen
      this.drawTrackRecess(
        this.layer1Fbo.fbo,
        trackRectCss,
        trackRadiusCss,
        trackFill,
        trackBorder,
        dpr
      );
      this.drawTrackRecess(
        null,
        trackRectCss,
        trackRadiusCss,
        trackFill,
        trackBorder,
        dpr
      );

      // Instant GPU copy layer1FBO -> tabsAccentFBO BEFORE drawing normal labels
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.layer1Fbo.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.tabsAccentFbo.fbo);
      gl.blitFramebuffer(
        0,
        0,
        this.widthPx,
        this.heightPx,
        0,
        0,
        this.widthPx,
        this.heightPx,
        gl.COLOR_BUFFER_BIT,
        gl.NEAREST
      );
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);

      // Composite crisp normal labels onto Screen & layer1FBO
      this.drawPremulTextureRect(null, this.tabNormalTex, trackRectCss, dpr, 1);
      this.drawPremulTextureRect(
        this.layer1Fbo.fbo,
        this.tabNormalTex,
        trackRectCss,
        dpr,
        1
      );

      // Composite vibrant accent labels onto tabsAccentFBO for Layer-2 refractive capsule
      this.drawPremulTextureRect(
        this.tabsAccentFbo.fbo,
        this.tabAccentTex,
        trackRectCss,
        dpr,
        1
      );

      // Layer-2 Tab Indicator Capsule sampling tabsAccentFBO (never feedback!)
      const capsuleBackdropTex =
        frame.tabs.capsuleBlurCss > 0.25
          ? this.runSeparableBlur(
              this.tabsAccentFbo.tex,
              frame.tabs.capsuleBlurCss * dpr,
              'tabCap'
            )
          : this.tabsAccentFbo.tex;

      this.drawGlass(null, capsuleBackdropTex, frame.tabs.capsuleGlass, dpr);
    }

    // 7) Layer-2 Right-Side LiquidButtons sampling layer1FBO
    if (frame.buttons.length > 0) {
      const btnBlur = (frame.buttonBackdropBlurCss ?? 0) * dpr;
      const btnBackdropTex =
        btnBlur > 0.25
          ? this.runSeparableBlur(this.layer1Fbo.tex, btnBlur, 'btn')
          : this.layer1Fbo.tex;

      for (let i = 0; i < frame.buttons.length; i++) {
        this.drawGlass(null, btnBackdropTex, frame.buttons[i], dpr);
      }
    }

    gl.bindVertexArray(null);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    destroyFboTarget(gl, this.sceneFbo);
    destroyFboTarget(gl, this.layer1Fbo);
    destroyFboTarget(gl, this.tabsAccentFbo);
    for (const pair of this.blurTiers.values()) {
      destroyFboTarget(gl, pair.temp);
      destroyFboTarget(gl, pair.out);
    }
    this.blurTiers.clear();

    gl.deleteTexture(this.weatherTex);
    gl.deleteTexture(this.scrollProxyTex);
    gl.deleteTexture(this.tabNormalTex);
    gl.deleteTexture(this.tabAccentTex);
    gl.deleteProgram(this.sceneProg);
    gl.deleteProgram(this.blurProg);
    gl.deleteProgram(this.glassProg);
    gl.deleteProgram(this.texBlitProg);
    gl.deleteProgram(this.recessProg);
    gl.deleteBuffer(this.quadVbo);
    gl.deleteVertexArray(this.vao);
  }
}
