// High-fidelity, CORS-safe viewport-band DOM backdrop rasterizer for scrolled <main> content.
// Uses a pruned top-down DOM walk so only nodes intersecting the Navbar/control band are
// rasterized in exact CSS paint order: card shells, CSS gradients, CORS-safe images (with
// automatic background CORS clone upgrade for cross-origin R2/CDN assets), inline pixel-art
// and vector SVGs, videos, and multi-line accurate text.

interface ParsedGradientStop {
  color: string;
  pos: number | null;
}

interface ParsedLinearGradient {
  kind: 'linear';
  angleDeg: number | null;
  cornerTo: string | null;
  stops: { color: string; pos: number }[];
}

interface ParsedRadialGradient {
  kind: 'radial';
  stops: { color: string; pos: number }[];
}

type ParsedGradient = ParsedLinearGradient | ParsedRadialGradient;

interface DrawableBitmap {
  source: HTMLImageElement | HTMLCanvasElement;
  width: number;
  height: number;
}

interface CorsImageEntry {
  status: 'loading' | 'ready' | 'failed';
  bitmap?: DrawableBitmap;
}

interface CachedVectorSvgEntry {
  key: string;
  status: 'loading' | 'ready' | 'failed';
  canvas?: HTMLCanvasElement;
}

const PRUNE_MARGIN_PX = 48;
const MAX_CORS_CACHE_SIZE = 32;
const MAX_CORS_BITMAP_DIM = 256;
const MAX_GRADIENT_CACHE_SIZE = 256;
const MAX_ORIGIN_CORS_FAILURES = 2;

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'LINK',
  'META',
  'HEAD',
  'TITLE',
]);

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'url',
  'tel',
  'email',
  'number',
]);

const imgDirectSafeCache = new WeakMap<HTMLImageElement, boolean>();
const mediaDirectSafeCache = new WeakMap<
  HTMLVideoElement | HTMLCanvasElement,
  boolean
>();
const corsCloneCache = new Map<string, CorsImageEntry>();
const corsOriginFailureCounts = new Map<string, number>();

const pixelSvgCache = new WeakMap<
  SVGSVGElement,
  { colorKey: string; canvas: HTMLCanvasElement }
>();
const vectorSvgCache = new WeakMap<SVGSVGElement, CachedVectorSvgEntry>();
const gradientParseCache = new Map<string, ParsedGradient[]>();

const assetReadyListeners = new Set<() => void>();

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;
let coarsePointerMq: MediaQueryList | null = null;

function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (!coarsePointerMq) {
    coarsePointerMq = window.matchMedia('(pointer: coarse)');
  }
  return coarsePointerMq.matches || window.innerWidth < 768;
}

/**
 * Downsamples a decoded image into a compact <=256px offscreen canvas so mobile RAM
 * stays tiny (KB instead of MB) and per-frame scroll drawImage stays sub-0.1ms.
 */
function downsampleImageBitmap(img: HTMLImageElement): DrawableBitmap {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const maxDim = Math.max(nw, nh);
  if (maxDim <= MAX_CORS_BITMAP_DIM) {
    return { source: img, width: nw, height: nh };
  }
  const scale = MAX_CORS_BITMAP_DIM / maxDim;
  const tw = Math.max(2, Math.round(nw * scale));
  const th = Math.max(2, Math.round(nh * scale));
  const off = document.createElement('canvas');
  off.width = tw;
  off.height = th;
  const octx = off.getContext('2d');
  if (!octx) {
    return { source: img, width: nw, height: nh };
  }
  octx.drawImage(img, 0, 0, tw, th);
  return { source: off, width: tw, height: th };
}

function notifyAllAssetReady() {
  for (const listener of assetReadyListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

function verifyImageUntainted(source: CanvasImageSource): boolean {
  try {
    if (!scratchCanvas) {
      scratchCanvas = document.createElement('canvas');
      scratchCanvas.width = 1;
      scratchCanvas.height = 1;
      scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!scratchCtx) return false;
    scratchCtx.clearRect(0, 0, 1, 1);
    scratchCtx.drawImage(source, 0, 0, 1, 1);
    scratchCtx.getImageData(0, 0, 1, 1);
    return true;
  } catch {
    // Discard tainted scratch canvas so future checks start clean
    scratchCanvas = null;
    scratchCtx = null;
    return false;
  }
}

function setBoundedMapEntry<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  maxSize: number
) {
  if (map.size >= maxSize && !map.has(key)) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function markOriginCorsFailure(origin: string) {
  corsOriginFailureCounts.set(
    origin,
    (corsOriginFailureCounts.get(origin) ?? 0) + 1
  );
}

function requestCorsClone(src: string, parsedUrl: URL) {
  const existing = corsCloneCache.get(src);
  if (existing) return;

  if (
    (corsOriginFailureCounts.get(parsedUrl.origin) ?? 0) >=
    MAX_ORIGIN_CORS_FAILURES
  ) {
    setBoundedMapEntry(
      corsCloneCache,
      src,
      { status: 'failed' },
      MAX_CORS_CACHE_SIZE
    );
    return;
  }

  setBoundedMapEntry(
    corsCloneCache,
    src,
    { status: 'loading' },
    MAX_CORS_CACHE_SIZE
  );

  const tryFetch = (targetUrl: string, allowBareFallback: boolean) => {
    const clone = new Image();
    clone.crossOrigin = 'anonymous';
    clone.decoding = 'async';

    clone.onload = () => {
      if (
        clone.naturalWidth > 0 &&
        clone.naturalHeight > 0 &&
        verifyImageUntainted(clone)
      ) {
        setBoundedMapEntry(
          corsCloneCache,
          src,
          { status: 'ready', bitmap: downsampleImageBitmap(clone) },
          MAX_CORS_CACHE_SIZE
        );
        notifyAllAssetReady();
      } else {
        markOriginCorsFailure(parsedUrl.origin);
        setBoundedMapEntry(
          corsCloneCache,
          src,
          { status: 'failed' },
          MAX_CORS_CACHE_SIZE
        );
      }
    };

    clone.onerror = () => {
      if (allowBareFallback && targetUrl !== src) {
        tryFetch(src, false);
        return;
      }
      markOriginCorsFailure(parsedUrl.origin);
      setBoundedMapEntry(
        corsCloneCache,
        src,
        { status: 'failed' },
        MAX_CORS_CACHE_SIZE
      );
    };

    clone.src = targetUrl;
  };

  // Append _cors=1 to bypass non-CORS HTTP cache entries from plain <img> loads
  const corsUrl = new URL(parsedUrl.toString());
  corsUrl.searchParams.set('_cors', '1');
  tryFetch(corsUrl.toString(), true);
}

/**
 * Returns a canvas-safe DrawableBitmap for drawing without tainting WebGL2.
 * For cross-origin DOM <img> loaded without `crossOrigin="anonymous"`, triggers a
 * one-time background CORS clone fetch (without ever mutating or breaking the DOM <img>).
 */
function resolveDrawableImage(img: HTMLImageElement): DrawableBitmap | null {
  if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return null;
  }
  const src = img.currentSrc || img.src;
  if (!src) return null;
  if (src.startsWith('data:') || src.startsWith('blob:')) {
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(src, window.location.href);
  } catch {
    return null;
  }
  if (parsedUrl.origin === window.location.origin) {
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  }

  // Cross-origin <img> without crossOrigin attribute always taints canvas;
  // skip synchronous GPU->CPU getImageData() readback and go straight to CORS clone cache.
  const hasCorsAttr =
    img.crossOrigin === 'anonymous' || img.crossOrigin === 'use-credentials';
  if (hasCorsAttr) {
    let directSafe = imgDirectSafeCache.get(img);
    if (directSafe === undefined) {
      directSafe = verifyImageUntainted(img);
      imgDirectSafeCache.set(img, directSafe);
    }
    if (directSafe) {
      return { source: img, width: img.naturalWidth, height: img.naturalHeight };
    }
  }

  // Check or kick off a clean background CORS clone
  const cached = corsCloneCache.get(src);
  if (cached) {
    return cached.status === 'ready' ? (cached.bitmap ?? null) : null;
  }

  requestCorsClone(src, parsedUrl);
  return null;
}

function resolveDrawableUrl(rawUrl: string): DrawableBitmap | null {
  if (!rawUrl) return null;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl, window.location.href);
  } catch {
    return null;
  }
  const src = parsedUrl.toString();
  const cached = corsCloneCache.get(src);
  if (cached) {
    return cached.status === 'ready' ? (cached.bitmap ?? null) : null;
  }

  if (
    src.startsWith('data:') ||
    src.startsWith('blob:') ||
    parsedUrl.origin === window.location.origin
  ) {
    setBoundedMapEntry(
      corsCloneCache,
      src,
      { status: 'loading' },
      MAX_CORS_CACHE_SIZE
    );
    const localImg = new Image();
    localImg.decoding = 'async';
    localImg.onload = () => {
      if (localImg.naturalWidth > 0 && localImg.naturalHeight > 0) {
        setBoundedMapEntry(
          corsCloneCache,
          src,
          { status: 'ready', bitmap: downsampleImageBitmap(localImg) },
          MAX_CORS_CACHE_SIZE
        );
        notifyAllAssetReady();
      } else {
        setBoundedMapEntry(
          corsCloneCache,
          src,
          { status: 'failed' },
          MAX_CORS_CACHE_SIZE
        );
      }
    };
    localImg.onerror = () => {
      setBoundedMapEntry(
        corsCloneCache,
        src,
        { status: 'failed' },
        MAX_CORS_CACHE_SIZE
      );
    };
    localImg.src = src;
    return null;
  }

  requestCorsClone(src, parsedUrl);
  return null;
}

function resolveInheritedSvgFill(
  rectEl: SVGRectElement,
  rootSvg: SVGSVGElement,
  fallbackColor: string
): string | null {
  let cur: Element | null = rectEl;
  while (cur) {
    const fill = cur.getAttribute('fill');
    if (fill) {
      if (fill === 'none' || fill.startsWith('url(')) return null;
      if (fill === 'currentColor') return fallbackColor;
      return fill;
    }
    if (cur === rootSvg) break;
    cur = cur.parentElement;
  }
  return null;
}

function resolveInheritedSvgOpacity(
  rectEl: SVGRectElement,
  rootSvg: SVGSVGElement
): number {
  let alpha = 1;
  let cur: Element | null = rectEl;
  while (cur) {
    const op = parseFloat(cur.getAttribute('opacity') || '1');
    if (Number.isFinite(op)) alpha *= op;
    if (cur === rectEl) {
      const fop = parseFloat(cur.getAttribute('fill-opacity') || '1');
      if (Number.isFinite(fop)) alpha *= fop;
    }
    if (cur === rootSvg) break;
    cur = cur.parentElement;
  }
  return alpha;
}

/**
 * Instant synchronous fast-path for pure-<rect> procedural pixel art (PixelAvatar, PixelPostCover).
 */
function getSimplePixelSvgBitmap(
  svg: SVGSVGElement,
  computedColor: string
): HTMLCanvasElement | null {
  const cached = pixelSvgCache.get(svg);
  if (cached && cached.colorKey === computedColor) return cached.canvas;

  // Any non-rect vector primitives, defs, gradients, or images must use the universal serializer
  if (
    svg.querySelector(
      'path, circle, ellipse, polygon, polyline, line, text, defs, use, image, linearGradient, radialGradient, mask, clipPath'
    )
  ) {
    return null;
  }

  const rects = svg.querySelectorAll('rect');
  if (rects.length === 0) return null;

  const vb = svg.viewBox?.baseVal;
  const vw = vb && vb.width > 0 ? vb.width : svg.clientWidth || 64;
  const vh = vb && vb.height > 0 ? vb.height : svg.clientHeight || 32;
  if (vw <= 0 || vh <= 0) return null;

  const scale = vw <= 96 && vh <= 96 ? 2 : 1;
  const cw = Math.max(2, Math.min(256, Math.round(vw * scale)));
  const ch = Math.max(2, Math.min(256, Math.round(vh * scale)));

  const off = document.createElement('canvas');
  off.width = cw;
  off.height = ch;
  const octx = off.getContext('2d');
  if (!octx) return null;

  octx.scale(cw / vw, ch / vh);
  let drewAny = false;
  for (let i = 0; i < rects.length; i++) {
    const rectEl = rects[i];
    const fill = resolveInheritedSvgFill(rectEl, svg, computedColor);
    if (!fill) continue;
    const rx = parseFloat(rectEl.getAttribute('x') || '0');
    const ry = parseFloat(rectEl.getAttribute('y') || '0');
    const rw = parseFloat(rectEl.getAttribute('width') || '0');
    const rh = parseFloat(rectEl.getAttribute('height') || '0');
    if (rw <= 0 || rh <= 0) continue;
    octx.globalAlpha = resolveInheritedSvgOpacity(rectEl, svg);
    octx.fillStyle = fill;
    octx.fillRect(rx, ry, rw, rh);
    drewAny = true;
  }
  octx.globalAlpha = 1;

  if (!drewAny) return null;
  pixelSvgCache.set(svg, { colorKey: computedColor, canvas: off });
  return off;
}

/**
 * Universal async cached rasterizer for ANY inline SVG (paths, gradients, Lucide icons,
 * Friends hero mountain/cat artwork, game emblems, etc.).
 */
function getVectorSvgBitmap(
  svg: SVGSVGElement,
  style: CSSStyleDeclaration,
  rect: DOMRect
): HTMLCanvasElement | null {
  const maxDim = Math.max(rect.width, rect.height);
  if (maxDim < 6) return null;

  const targetScale = maxDim <= 64 ? 2 : 1.5;
  const cw = Math.max(
    4,
    Math.min(512, Math.round(rect.width * targetScale))
  );
  const ch = Math.max(
    4,
    Math.min(512, Math.round(rect.height * targetScale))
  );
  const key = `${style.color}|${style.stroke}|${style.fill}|${cw}x${ch}`;

  const existing = vectorSvgCache.get(svg);
  if (existing && existing.key === key) {
    return existing.status === 'ready' ? (existing.canvas ?? null) : null;
  }

  vectorSvgCache.set(svg, { key, status: 'loading' });

  try {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(cw));
    clone.setAttribute('height', String(ch));
    clone.setAttribute('color', style.color);
    clone.style.color = style.color;

    if (!clone.getAttribute('viewBox')) {
      const vb = svg.viewBox?.baseVal;
      if (vb && vb.width > 0 && vb.height > 0) {
        clone.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.width} ${vb.height}`);
      } else {
        clone.setAttribute(
          'viewBox',
          `0 0 ${Math.max(1, rect.width)} ${Math.max(1, rect.height)}`
        );
      }
    }

    // Remove any external <image> links inside SVG that would taint the canvas
    const innerImages = clone.querySelectorAll('image');
    for (let i = 0; i < innerImages.length; i++) {
      const href =
        innerImages[i].getAttribute('href') ||
        innerImages[i].getAttribute('xlink:href') ||
        '';
      if (href && !href.startsWith('data:')) {
        innerImages[i].remove();
      }
    }

    const xml = new XMLSerializer().serializeToString(clone);
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const off = document.createElement('canvas');
        off.width = cw;
        off.height = ch;
        const octx = off.getContext('2d');
        if (!octx) {
          vectorSvgCache.set(svg, { key, status: 'failed' });
          return;
        }
        octx.drawImage(img, 0, 0, cw, ch);
        vectorSvgCache.set(svg, { key, status: 'ready', canvas: off });
        notifyAllAssetReady();
      } catch {
        vectorSvgCache.set(svg, { key, status: 'failed' });
      }
    };
    img.onerror = () => {
      vectorSvgCache.set(svg, { key, status: 'failed' });
    };
    img.src = dataUrl;
  } catch {
    vectorSvgCache.set(svg, { key, status: 'failed' });
  }

  return null;
}

// ---- CSS background-image (linear-gradient / radial-gradient / url) parser ----

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseColorStopToken(token: string): ParsedGradientStop[] {
  // Split top-level whitespace outside parens so rgb(1, 2, 3) / oklch(...) stays intact
  const pieces: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (/\s/.test(ch) && depth === 0) {
      if (i > start) pieces.push(token.slice(start, i));
      start = i + 1;
    }
  }
  if (start < token.length) pieces.push(token.slice(start));
  if (pieces.length === 0) return [];

  const color = pieces[0];
  if (pieces.length === 1) {
    return [{ color, pos: null }];
  }

  const out: ParsedGradientStop[] = [];
  for (let i = 1; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.endsWith('%')) {
      const pct = parseFloat(p);
      if (Number.isFinite(pct)) {
        out.push({ color, pos: Math.max(0, Math.min(1, pct / 100)) });
      }
    }
  }
  return out.length > 0 ? out : [{ color, pos: null }];
}

function finalizeGradientStops(
  rawStops: ParsedGradientStop[]
): { color: string; pos: number }[] {
  if (rawStops.length === 0) return [];
  if (rawStops.length === 1) {
    return [{ color: rawStops[0].color, pos: rawStops[0].pos ?? 0 }];
  }

  const positions = rawStops.map((s) => s.pos);
  if (positions[0] === null) positions[0] = 0;
  if (positions[positions.length - 1] === null) {
    positions[positions.length - 1] = 1;
  }

  let i = 0;
  while (i < positions.length) {
    if (positions[i] !== null) {
      i++;
      continue;
    }
    const startIdx = i - 1;
    let endIdx = i;
    while (endIdx < positions.length && positions[endIdx] === null) {
      endIdx++;
    }
    const startPos = positions[startIdx] ?? 0;
    const endPos = positions[endIdx] ?? 1;
    const span = endIdx - startIdx;
    for (let j = startIdx + 1; j < endIdx; j++) {
      positions[j] = startPos + ((endPos - startPos) * (j - startIdx)) / span;
    }
    i = endIdx + 1;
  }

  return rawStops.map((s, idx) => ({
    color: s.color,
    pos: Math.max(0, Math.min(1, positions[idx] ?? 0)),
  }));
}

function parseLinearDirection(
  rawDir: string
): { isDirection: boolean; angleDeg: number | null; cornerTo: string | null } {
  // Strip Tailwind v4 CSS Color 4 interpolation clause ("in oklab", "in oklch longer hue", "in srgb")
  const cleaned = rawDir
    .replace(/\bin\s+[a-z0-9-]+(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?/i, '')
    .trim()
    .toLowerCase();

  if (!cleaned) {
    return { isDirection: true, angleDeg: 180, cornerTo: null };
  }

  if (cleaned.startsWith('to ')) {
    const dir = cleaned.slice(3).trim().replace(/\s+/g, ' ');
    if (dir === 'top') return { isDirection: true, angleDeg: 0, cornerTo: null };
    if (dir === 'right')
      return { isDirection: true, angleDeg: 90, cornerTo: null };
    if (dir === 'bottom')
      return { isDirection: true, angleDeg: 180, cornerTo: null };
    if (dir === 'left')
      return { isDirection: true, angleDeg: 270, cornerTo: null };
    return { isDirection: true, angleDeg: null, cornerTo: dir };
  }

  const angleMatch = cleaned.match(/^(-?[0-9.]+)(deg|rad|grad|turn)$/);
  if (angleMatch) {
    const num = parseFloat(angleMatch[1]);
    const unit = angleMatch[2];
    if (Number.isFinite(num)) {
      let deg = num;
      if (unit === 'rad') deg = (num * 180) / Math.PI;
      else if (unit === 'grad') deg = num * 0.9;
      else if (unit === 'turn') deg = num * 360;
      return { isDirection: true, angleDeg: deg, cornerTo: null };
    }
  }

  return { isDirection: false, angleDeg: 180, cornerTo: null };
}

function parseBackgroundGradients(bgImage: string): ParsedGradient[] {
  if (!bgImage || bgImage === 'none' || !bgImage.includes('gradient(')) {
    return [];
  }
  const cached = gradientParseCache.get(bgImage);
  if (cached) return cached;

  const layers = splitTopLevelCommas(bgImage);
  const parsed: ParsedGradient[] = [];

  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const fnMatch = layer.match(/^(linear-gradient|radial-gradient)\(([\s\S]+)\)$/i);
    if (!fnMatch) continue;
    const kind = fnMatch[1].toLowerCase();
    const args = splitTopLevelCommas(fnMatch[2]);
    if (args.length < 2) continue;

    if (kind === 'linear-gradient') {
      const dirInfo = parseLinearDirection(args[0]);
      const stopArgs = dirInfo.isDirection ? args.slice(1) : args;
      const rawStops: ParsedGradientStop[] = [];
      for (const a of stopArgs) {
        rawStops.push(...parseColorStopToken(a));
      }
      const stops = finalizeGradientStops(rawStops);
      if (stops.length >= 2) {
        parsed.push({
          kind: 'linear',
          angleDeg: dirInfo.angleDeg,
          cornerTo: dirInfo.cornerTo,
          stops,
        });
      }
    } else {
      // Radial gradient: optional first shape/position arg (contains "at ", "circle", "ellipse", "closest", "farthest")
      const firstIsSpec =
        /\b(circle|ellipse|at|closest|farthest|in)\b/i.test(args[0]) &&
        !args[0].startsWith('rgb') &&
        !args[0].startsWith('oklch') &&
        !args[0].startsWith('hsl') &&
        !args[0].startsWith('#');
      const stopArgs = firstIsSpec ? args.slice(1) : args;
      const rawStops: ParsedGradientStop[] = [];
      for (const a of stopArgs) {
        rawStops.push(...parseColorStopToken(a));
      }
      const stops = finalizeGradientStops(rawStops);
      if (stops.length >= 2) {
        parsed.push({ kind: 'radial', stops });
      }
    }
  }

  setBoundedMapEntry(
    gradientParseCache,
    bgImage,
    parsed,
    MAX_GRADIENT_CACHE_SIZE
  );
  return parsed;
}

function buildCanvasGradient(
  ctx: CanvasRenderingContext2D,
  grad: ParsedGradient,
  x: number,
  y: number,
  w: number,
  h: number
): CanvasGradient | null {
  if (w <= 0 || h <= 0) return null;

  let canvasGrad: CanvasGradient;
  if (grad.kind === 'radial') {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const r = Math.max(w, h) * 0.65;
    canvasGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, r));
  } else if (grad.cornerTo) {
    const toRight = grad.cornerTo.includes('right');
    const toLeft = grad.cornerTo.includes('left');
    const toBottom = grad.cornerTo.includes('bottom');
    const toTop = grad.cornerTo.includes('top');
    const x0 = toRight ? x : toLeft ? x + w : x + w * 0.5;
    const x1 = toRight ? x + w : toLeft ? x : x + w * 0.5;
    const y0 = toBottom ? y : toTop ? y + h : y + h * 0.5;
    const y1 = toBottom ? y + h : toTop ? y : y + h * 0.5;
    canvasGrad = ctx.createLinearGradient(x0, y0, x1, y1);
  } else {
    const deg = grad.angleDeg ?? 180;
    const rad = ((deg - 90) * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const halfLen = (Math.abs(w * dx) + Math.abs(h * dy)) * 0.5;
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    canvasGrad = ctx.createLinearGradient(
      cx - dx * halfLen,
      cy - dy * halfLen,
      cx + dx * halfLen,
      cy + dy * halfLen
    );
  }

  let added = 0;
  for (let i = 0; i < grad.stops.length; i++) {
    const s = grad.stops[i];
    try {
      canvasGrad.addColorStop(s.pos, s.color);
      added++;
    } catch {
      // Skip unsupported color syntax
    }
  }
  return added >= 2 ? canvasGrad : null;
}

function extractCssBackgroundUrl(bgImage: string): string | null {
  if (!bgImage || bgImage === 'none' || !bgImage.includes('url(')) return null;
  const match = bgImage.match(/url\((['"]?)(.*?)\1\)/);
  return match && match[2] ? match[2] : null;
}

// ---- Geometry & color helpers ----

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (radius <= 0.5) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function parseRadius(style: CSSStyleDeclaration): number {
  const raw = parseFloat(style.borderTopLeftRadius);
  return Number.isFinite(raw) ? raw : 0;
}

function isNonTransparentColor(color: string): boolean {
  if (!color || color === 'transparent') return false;
  if (color === 'rgba(0, 0, 0, 0)') return false;
  const rgbaMatch = color.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)/);
  if (rgbaMatch && parseFloat(rgbaMatch[1]) < 0.02) return false;
  // CSS Color 4 slash alpha: rgb(r g b / 0) or oklch(... / 0)
  const slashMatch = color.match(/\/\s*([0-9.]+%?)\s*\)$/);
  if (slashMatch) {
    const rawA = slashMatch[1];
    const alpha = rawA.endsWith('%') ? parseFloat(rawA) / 100 : parseFloat(rawA);
    if (Number.isFinite(alpha) && alpha < 0.02) return false;
  }
  return true;
}

function drawFittedMedia(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  naturalW: number,
  naturalH: number,
  x: number,
  y: number,
  w: number,
  h: number,
  objectFit: string
) {
  const imgAspect = naturalW / Math.max(1, naturalH);
  const boxAspect = w / Math.max(1, h);
  let dw = w;
  let dh = h;
  let dx = x;
  let dy = y;

  if (objectFit === 'cover') {
    if (imgAspect > boxAspect) {
      dw = h * imgAspect;
      dx = x - (dw - w) * 0.5;
    } else {
      dh = w / imgAspect;
      dy = y - (dh - h) * 0.5;
    }
  } else if (objectFit === 'contain') {
    if (imgAspect > boxAspect) {
      dh = w / imgAspect;
      dy = y + (h - dh) * 0.5;
    } else {
      dw = h * imgAspect;
      dx = x + (w - dw) * 0.5;
    }
  }

  ctx.drawImage(source, dx, dy, dw, dh);
}

function applyTextTransform(text: string, transform: string): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  return text;
}

export class ScrollBackdropProxy {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private range: Range | null = null;
  private assetListener: (() => void) | null = null;
  hasContent = false;

  constructor(onAssetReady?: () => void) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2;
    this.canvas.height = 2;
    this.ctx = this.canvas.getContext('2d');
    if (onAssetReady) {
      this.setOnAssetReady(onAssetReady);
    }
  }

  setOnAssetReady(listener: (() => void) | null) {
    if (this.assetListener) {
      assetReadyListeners.delete(this.assetListener);
      this.assetListener = null;
    }
    if (listener) {
      this.assetListener = listener;
      assetReadyListeners.add(listener);
    }
  }

  dispose() {
    this.setOnAssetReady(null);
    this.range = null;
  }

  capture(bandRect: DOMRect, isDark: boolean, allowAtScrollTop = false): boolean {
    const ctx = this.ctx;
    if (!ctx) {
      this.hasContent = false;
      return false;
    }

    const isMobile = isMobileViewport();
    // Cap mobile proxy DPR at 1.0 (2.25x less fill/upload than 1.5; visually identical under 4.5px glass blur)
    const dpr = isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(2, Math.round(bandRect.width * dpr));
    const h = Math.max(2, Math.round(bandRect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const mainEl = document.querySelector('main');
    if (!mainEl) {
      this.hasContent = false;
      return false;
    }

    const mainRect = mainEl.getBoundingClientRect();
    if (
      mainRect.bottom <= bandRect.top ||
      mainRect.top >= bandRect.bottom ||
      (!allowAtScrollTop && window.scrollY <= 1)
    ) {
      this.hasContent = false;
      return false;
    }

    if (!this.range) {
      this.range = document.createRange();
    }
    const range = this.range;

    ctx.save();
    ctx.scale(dpr, dpr);

    const bandLeft = bandRect.left;
    const bandTop = bandRect.top;
    const bandRight = bandRect.right;
    const bandBottom = bandRect.bottom;

    const maxElements = isMobile ? 120 : 280;
    const maxTextDraws = isMobile ? 32 : 100;
    const maxWrappedLines = isMobile ? 2 : 4;

    let visitedElements = 0;
    let textDraws = 0;
    let drawn = false;

    const intersects = (r: DOMRect) =>
      r.width > 0.5 &&
      r.height > 0.5 &&
      r.bottom > bandTop &&
      r.top < bandBottom &&
      r.right > bandLeft &&
      r.left < bandRight;

    const nearBand = (r: DOMRect) =>
      r.bottom >= bandTop - PRUNE_MARGIN_PX &&
      r.top <= bandBottom + PRUNE_MARGIN_PX &&
      r.right >= bandLeft - PRUNE_MARGIN_PX &&
      r.left <= bandRight + PRUNE_MARGIN_PX;

    const findOffsetForLineY = (
      textNode: Text,
      len: number,
      targetY: number
    ): number => {
      let lo = 0;
      let hi = len;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        range.setStart(textNode, mid);
        range.setEnd(textNode, len);
        const cr = range.getClientRects();
        if (cr.length === 0 || cr[0].top >= targetY) {
          hi = mid;
        } else {
          lo = mid + 1;
        }
      }
      return lo;
    };

    const drawTextNode = (
      textNode: Text,
      parentRect: DOMRect,
      parentStyle: CSSStyleDeclaration,
      alpha: number,
      bgClipGradients: ParsedGradient[] | null
    ) => {
      if (textDraws >= maxTextDraws) return;
      const raw = textNode.nodeValue;
      if (!raw || !raw.trim()) return;

      const isBgClip = bgClipGradients !== null && bgClipGradients.length > 0;
      const textColor = parentStyle.color;
      if (!isBgClip && !isNonTransparentColor(textColor)) return;

      const fontSize = parseFloat(parentStyle.fontSize) || 14;
      if (fontSize < 6) return;

      range.selectNodeContents(textNode);
      const bounding = range.getBoundingClientRect();
      if (!intersects(bounding)) return;

      const clientRects = range.getClientRects();
      if (clientRects.length === 0) return;

      const whiteSpace = parentStyle.whiteSpace;
      const preserveWhitespace =
        whiteSpace === 'pre' ||
        whiteSpace === 'pre-wrap' ||
        whiteSpace === 'break-spaces';
      const fontStyle =
        parentStyle.fontStyle === 'italic' || parentStyle.fontStyle === 'oblique'
          ? `${parentStyle.fontStyle} `
          : '';
      const fontSpec = `${fontStyle}${parentStyle.fontWeight} ${fontSize}px ${parentStyle.fontFamily}`;

      let fillStyle: string | CanvasGradient = textColor;
      if (isBgClip && bgClipGradients && bgClipGradients.length > 0) {
        const built = buildCanvasGradient(
          ctx,
          bgClipGradients[0],
          parentRect.left - bandLeft,
          parentRect.top - bandTop,
          parentRect.width,
          parentRect.height
        );
        if (built) fillStyle = built;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = fontSpec;
      ctx.fillStyle = fillStyle;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      if (clientRects.length === 1) {
        const tr = clientRects[0];
        if (intersects(tr)) {
          const content = applyTextTransform(
            preserveWhitespace ? raw : raw.replace(/\s+/g, ' ').trim(),
            parentStyle.textTransform
          );
          if (content) {
            ctx.fillText(
              content,
              tr.left - bandLeft,
              tr.top - bandTop + tr.height * 0.5
            );
            textDraws++;
            drawn = true;
          }
        }
      } else {
        const len = raw.length;
        let drawnLines = 0;
        let lastLineBottom = -Infinity;

        for (
          let i = 0;
          i < clientRects.length && drawnLines < maxWrappedLines;
          i++
        ) {
          const lr = clientRects[i];
          if (!intersects(lr)) continue;
          // Deduplicate adjacent rects on the same visual line
          if (Math.abs(lr.bottom - lastLineBottom) < 2) continue;
          lastLineBottom = lr.bottom;

          const startIdx = findOffsetForLineY(textNode, len, lr.top - 2);
          const endIdx = findOffsetForLineY(textNode, len, lr.bottom - 2);
          if (endIdx <= startIdx) continue;

          const slice = applyTextTransform(
            preserveWhitespace
              ? raw.slice(startIdx, endIdx)
              : raw.slice(startIdx, endIdx).replace(/\s+/g, ' ').trim(),
            parentStyle.textTransform
          );
          if (!slice) continue;

          ctx.fillText(
            slice,
            lr.left - bandLeft,
            lr.top - bandTop + lr.height * 0.5
          );
          drawnLines++;
          textDraws++;
          drawn = true;
          if (textDraws >= maxTextDraws) break;
        }
      }

      ctx.restore();
    };

    const drawBoxBackgroundAndBorder = (
      el: Element,
      r: DOMRect,
      style: CSSStyleDeclaration,
      alpha: number,
      isBgClipText: boolean
    ): ParsedGradient[] => {
      const x = r.left - bandLeft;
      const y = r.top - bandTop;
      const rad = parseRadius(style);

      const gradients = parseBackgroundGradients(style.backgroundImage);
      const cssBgUrl = !isBgClipText
        ? extractCssBackgroundUrl(style.backgroundImage)
        : null;

      if (!isBgClipText) {
        const isTgCard = el.classList.contains('tg-surface');
        const rawBg = style.backgroundColor;
        const hasSolidBg = isNonTransparentColor(rawBg);
        const hasGradients = gradients.length > 0;
        const fallbackTgBg =
          !hasSolidBg && !hasGradients && isTgCard
            ? isDark
              ? 'rgba(11, 20, 38, 0.72)'
              : 'rgba(244, 249, 255, 0.74)'
            : null;

        if (hasSolidBg || fallbackTgBg || hasGradients || cssBgUrl) {
          ctx.save();
          ctx.globalAlpha = alpha;
          drawRoundedRectPath(ctx, x, y, r.width, r.height, rad);

          if (hasSolidBg || fallbackTgBg) {
            ctx.fillStyle = hasSolidBg ? rawBg : (fallbackTgBg as string);
            ctx.fill();
            drawn = true;
          }

          // CSS multi-layer backgrounds paint back-to-front (reverse order)
          for (let i = gradients.length - 1; i >= 0; i--) {
            const canvasGrad = buildCanvasGradient(
              ctx,
              gradients[i],
              x,
              y,
              r.width,
              r.height
            );
            if (canvasGrad) {
              ctx.fillStyle = canvasGrad;
              ctx.fill();
              drawn = true;
            }
          }

          if (cssBgUrl) {
            const bgImg = resolveDrawableUrl(cssBgUrl);
            if (bgImg) {
              ctx.save();
              ctx.clip();
              drawFittedMedia(
                ctx,
                bgImg.source,
                bgImg.width,
                bgImg.height,
                x,
                y,
                r.width,
                r.height,
                style.backgroundSize === 'contain' ? 'contain' : 'cover'
              );
              ctx.restore();
              drawn = true;
            }
          }

          ctx.restore();
        }
      }

      // Draw uniform rounded border or per-side divider/accent borders (e.g. blockquote border-l-4)
      const bt = parseFloat(style.borderTopWidth) || 0;
      const br = parseFloat(style.borderRightWidth) || 0;
      const bb = parseFloat(style.borderBottomWidth) || 0;
      const bl = parseFloat(style.borderLeftWidth) || 0;

      if (bt > 0 || br > 0 || bb > 0 || bl > 0) {
        const uniform =
          bt > 0 &&
          Math.abs(bt - br) < 0.1 &&
          Math.abs(bt - bb) < 0.1 &&
          Math.abs(bt - bl) < 0.1 &&
          style.borderTopColor === style.borderBottomColor &&
          style.borderTopColor === style.borderLeftColor;

        if (uniform) {
          if (isNonTransparentColor(style.borderTopColor)) {
            ctx.save();
            ctx.globalAlpha = alpha;
            drawRoundedRectPath(ctx, x, y, r.width, r.height, rad);
            ctx.strokeStyle = style.borderTopColor;
            ctx.lineWidth = Math.min(bt, 2.5);
            ctx.stroke();
            ctx.restore();
            drawn = true;
          }
        } else {
          ctx.save();
          ctx.globalAlpha = alpha;
          if (bt > 0 && isNonTransparentColor(style.borderTopColor)) {
            ctx.fillStyle = style.borderTopColor;
            ctx.fillRect(x, y, r.width, Math.min(bt, 4));
            drawn = true;
          }
          if (bb > 0 && isNonTransparentColor(style.borderBottomColor)) {
            ctx.fillStyle = style.borderBottomColor;
            ctx.fillRect(
              x,
              y + r.height - Math.min(bb, 4),
              r.width,
              Math.min(bb, 4)
            );
            drawn = true;
          }
          if (bl > 0 && isNonTransparentColor(style.borderLeftColor)) {
            ctx.fillStyle = style.borderLeftColor;
            ctx.fillRect(x, y, Math.min(bl, 6), r.height);
            drawn = true;
          }
          if (br > 0 && isNonTransparentColor(style.borderRightColor)) {
            ctx.fillStyle = style.borderRightColor;
            ctx.fillRect(
              x + r.width - Math.min(br, 6),
              y,
              Math.min(br, 6),
              r.height
            );
            drawn = true;
          }
          ctx.restore();
        }
      }

      return gradients;
    };

    const walk = (el: Element, parentAlpha: number) => {
      if (visitedElements >= maxElements) return;

      const tag = el.tagName;
      if (SKIP_TAGS.has(tag)) return;

      // Skip decorative WebGL / caustics overlay canvases inside cards (blank or GPU sync stall)
      if (
        tag === 'CANVAS' &&
        (el.classList.contains('tg-caustics-canvas') ||
          el.getAttribute('aria-hidden') === 'true')
      ) {
        return;
      }

      const r = el.getBoundingClientRect();
      const hasBox = r.width > 0.5 || r.height > 0.5;
      // O(1) subtree pruning for sections/cards outside the Navbar strip
      if (hasBox && !nearBand(r)) {
        return;
      }

      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return;
      }

      // Skip Tailwind sr-only / visually-hidden elements
      if (
        (r.width <= 1.5 &&
          r.height <= 1.5 &&
          (style.overflow === 'hidden' || style.overflow === 'clip')) ||
        style.clip === 'rect(0px, 0px, 0px, 0px)' ||
        style.clipPath === 'inset(50%)'
      ) {
        return;
      }

      const selfOpacity = parseFloat(style.opacity);
      const alpha =
        parentAlpha * (Number.isFinite(selfOpacity) ? selfOpacity : 1);
      if (alpha < 0.03) return;

      visitedElements++;

      const inBand = hasBox && intersects(r);
      const isBgClipText =
        style.backgroundClip === 'text' ||
        (style as unknown as { webkitBackgroundClip?: string })
          .webkitBackgroundClip === 'text';

      let gradients: ParsedGradient[] = [];
      if (inBand && el !== mainEl) {
        gradients = drawBoxBackgroundAndBorder(
          el,
          r,
          style,
          alpha,
          isBgClipText
        );
      }

      // Leaf media elements
      if (tag === 'svg' || tag === 'SVG') {
        if (inBand) {
          const svg = el as SVGSVGElement;
          const simpleBmp = getSimplePixelSvgBitmap(svg, style.color);
          const bmp = simpleBmp ?? getVectorSvgBitmap(svg, style, r);
          if (bmp) {
            const x = r.left - bandLeft;
            const y = r.top - bandTop;
            const rad = parseRadius(style);
            ctx.save();
            ctx.globalAlpha = alpha;
            if (rad > 0.5) {
              drawRoundedRectPath(ctx, x, y, r.width, r.height, rad);
              ctx.clip();
            }
            ctx.imageSmoothingEnabled = !simpleBmp;
            ctx.drawImage(bmp, x, y, r.width, r.height);
            ctx.imageSmoothingEnabled = true;
            ctx.restore();
            drawn = true;
          }
        }
        return;
      }

      if (tag === 'IMG') {
        if (inBand) {
          const img = el as HTMLImageElement;
          const x = r.left - bandLeft;
          const y = r.top - bandTop;
          const rad = parseRadius(style);
          const drawable = resolveDrawableImage(img);

          ctx.save();
          ctx.globalAlpha = alpha;
          if (rad > 0.5) {
            drawRoundedRectPath(ctx, x, y, r.width, r.height, rad);
            ctx.clip();
          } else {
            ctx.beginPath();
            ctx.rect(x, y, r.width, r.height);
            ctx.clip();
          }

          if (drawable) {
            drawFittedMedia(
              ctx,
              drawable.source,
              drawable.width,
              drawable.height,
              x,
              y,
              r.width,
              r.height,
              style.objectFit || 'fill'
            );
          } else if (img.complete && img.naturalWidth > 0) {
            // Soft placeholder while background CORS clone loads (or if origin blocks CORS)
            const bg = style.backgroundColor;
            ctx.fillStyle = isNonTransparentColor(bg)
              ? bg
              : isDark
                ? 'rgba(30, 41, 59, 0.72)'
                : 'rgba(203, 213, 225, 0.68)';
            ctx.fillRect(x, y, r.width, r.height);
          }
          ctx.restore();
          drawn = true;
        }
        return;
      }

      if (tag === 'VIDEO') {
        if (inBand) {
          const video = el as HTMLVideoElement;
          if (
            video.readyState >= 2 &&
            video.videoWidth > 0 &&
            video.videoHeight > 0
          ) {
            let safe = mediaDirectSafeCache.get(video);
            if (safe === undefined) {
              safe = verifyImageUntainted(video);
              mediaDirectSafeCache.set(video, safe);
            }
            if (safe) {
              const x = r.left - bandLeft;
              const y = r.top - bandTop;
              const rad = parseRadius(style);
              ctx.save();
              ctx.globalAlpha = alpha;
              if (rad > 0.5) {
                drawRoundedRectPath(ctx, x, y, r.width, r.height, rad);
                ctx.clip();
              } else {
                ctx.beginPath();
                ctx.rect(x, y, r.width, r.height);
                ctx.clip();
              }
              drawFittedMedia(
                ctx,
                video,
                video.videoWidth,
                video.videoHeight,
                x,
                y,
                r.width,
                r.height,
                style.objectFit || 'cover'
              );
              ctx.restore();
              drawn = true;
            }
          }
        }
        return;
      }

      if (tag === 'CANVAS') {
        if (inBand) {
          const cvs = el as HTMLCanvasElement;
          if (cvs.width > 0 && cvs.height > 0) {
            let safe = mediaDirectSafeCache.get(cvs);
            if (safe === undefined) {
              safe = verifyImageUntainted(cvs);
              mediaDirectSafeCache.set(cvs, safe);
            }
            if (safe) {
              const x = r.left - bandLeft;
              const y = r.top - bandTop;
              ctx.save();
              ctx.globalAlpha = alpha;
              ctx.drawImage(cvs, x, y, r.width, r.height);
              ctx.restore();
              drawn = true;
            }
          }
        }
        return;
      }

      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (inBand && textDraws < maxTextDraws) {
          const inputEl = el as HTMLInputElement | HTMLTextAreaElement;
          const isTextLike =
            tag === 'TEXTAREA' ||
            TEXT_INPUT_TYPES.has((inputEl.type || 'text').toLowerCase());
          const label = inputEl.value || inputEl.placeholder;
          if (isTextLike && label) {
            const fontSize = parseFloat(style.fontSize) || 13;
            const padLeft = parseFloat(style.paddingLeft) || 8;
            const x = r.left - bandLeft;
            const y = r.top - bandTop;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y, r.width, r.height);
            ctx.clip();
            ctx.globalAlpha = alpha * (inputEl.value ? 1 : 0.45);
            ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
            ctx.fillStyle = style.color;
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'left';
            ctx.fillText(label, x + padLeft, y + r.height * 0.5);
            ctx.restore();
            textDraws++;
            drawn = true;
          }
        }
        return;
      }

      // Apply overflow clip so rounded image containers, progress bars, and truncated text stay clean
      const clipsContent =
        el !== mainEl &&
        hasBox &&
        (style.overflowX === 'hidden' ||
          style.overflowX === 'clip' ||
          style.overflowX === 'auto' ||
          style.overflowX === 'scroll' ||
          style.overflowY === 'hidden' ||
          style.overflowY === 'clip' ||
          style.overflowY === 'auto' ||
          style.overflowY === 'scroll');

      if (clipsContent) {
        ctx.save();
        drawRoundedRectPath(
          ctx,
          r.left - bandLeft,
          r.top - bandTop,
          r.width,
          r.height,
          parseRadius(style)
        );
        ctx.clip();
      }

      const bgClipGrads = isBgClipText ? gradients : null;

      for (let child = el.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          walk(child as Element, alpha);
        } else if (child.nodeType === Node.TEXT_NODE && (!hasBox || inBand)) {
          drawTextNode(child as Text, r, style, alpha, bgClipGrads);
        }
      }

      if (clipsContent) {
        ctx.restore();
      }
    };

    walk(mainEl, 1);

    ctx.restore();
    this.hasContent = drawn;
    return drawn;
  }
}
