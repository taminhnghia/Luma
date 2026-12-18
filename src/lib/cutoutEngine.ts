import type { BackdropStyleId, CutoutConfig, CutoutRefineStroke } from "../types/studio";
import { BACKDROP_PRESETS } from "./filters";

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function skinCue(r: number, g: number, b: number): number {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const dCb = (cb - 104) / 26;
  const dCr = (cr - 151) / 24;
  const dSq = dCb * dCb + dCr * dCr;
  if (dSq >= 1.7) return 0;
  return Math.max(0, 1 - dSq / 1.7);
}

const matteCache = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  { key: string; canvas: HTMLCanvasElement }
>();

/**
 * Fast client-side edge-aware portrait foreground alpha matte generator.
 * Cached per source image & parameters so switching backdrops or dragging tone sliders is instant (<3ms).
 */
export function buildSubjectAlphaMaskCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  options: {
    threshold: number;   // 20..80
    edgeFeather: number; // 0..100
    refineStrokes?: CutoutRefineStroke[];
  }
): HTMLCanvasElement {
  const strokeSig = options.refineStrokes
    ? options.refineStrokes.map((s) => `${s.id}:${s.keep ? 1 : 0}`).join(",")
    : "";
  const cacheKey = `${options.threshold}|${Math.round(options.edgeFeather / 4)}|${strokeSig}`;
  const cached = matteCache.get(source);
  if (cached && cached.key === cacheKey) {
    return cached.canvas;
  }

  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  // Fast working resolution for instant interactive feel
  const maxWork = 192;
  const scale = Math.min(1, maxWork / Math.max(srcW, srcH));
  const w = Math.max(32, Math.round(srcW * scale));
  const h = Math.max(32, Math.round(srcH * scale));

  const work = document.createElement("canvas");
  work.width = w;
  work.height = h;
  const wCtx = work.getContext("2d", { willReadFrequently: true })!;
  wCtx.drawImage(source, 0, 0, w, h);
  const imgData = wCtx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // 1. Sample background color clusters along left, right, and top perimeter bands
  const bgSamples: Array<[number, number, number]> = [];
  const stepX = Math.max(2, Math.floor(w / 16));
  const stepY = Math.max(2, Math.floor(h / 16));

  for (let x = 0; x < w; x += stepX) {
    for (const y of [1, Math.min(h - 2, Math.round(h * 0.04))]) {
      const i = (y * w + x) * 4;
      bgSamples.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  for (let y = 0; y < Math.round(h * 0.85); y += stepY) {
    for (const x of [1, Math.min(w - 2, Math.round(w * 0.04)), Math.max(1, w - 2), Math.max(1, Math.round(w * 0.96))]) {
      const i = (y * w + x) * 4;
      bgSamples.push([data[i], data[i + 1], data[i + 2]]);
    }
  }

  const bgClusters: Array<[number, number, number]> = [];
  for (const s of bgSamples) {
    let close = false;
    for (const c of bgClusters) {
      const dr = s[0] - c[0];
      const dg = s[1] - c[1];
      const db = s[2] - c[2];
      if (dr * dr + dg * dg + db * db < 680) {
        close = true;
        break;
      }
    }
    if (!close) {
      bgClusters.push(s);
      if (bgClusters.length >= 10) break;
    }
  }

  // 2. Score every pixel for foreground probability
  const prob = new Float32Array(w * h);
  const threshNorm = (options.threshold - 50) / 50;
  const cutoff = 0.48 + threshNorm * 0.24;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      let minDistSq = 999999;
      for (let c = 0; c < bgClusters.length; c++) {
        const bc = bgClusters[c];
        const dr = r - bc[0];
        const dg = g - bc[1];
        const db = b - bc[2];
        const dSq = dr * dr * 0.34 + dg * dg * 0.44 + db * db * 0.22;
        if (dSq < minDistSq) minDistSq = dSq;
      }
      const colorDist = Math.min(1, Math.sqrt(minDistSq) / 72);

      const centerX = 0.5;
      const headDx = (nx - centerX) / 0.29;
      const headDy = (ny - 0.36) / 0.28;
      const headPrior = Math.exp(-(headDx * headDx + headDy * headDy) * 1.15);

      const torsoWidth = 0.24 + Math.max(0, ny - 0.4) * 0.55;
      const torsoDx = (nx - centerX) / torsoWidth;
      const torsoDy = ny < 0.42 ? (0.42 - ny) * 3.8 : 0;
      const torsoPrior = Math.exp(-(torsoDx * torsoDx * 1.05 + torsoDy * torsoDy));

      const spatialPrior = headPrior > torsoPrior * 0.94 ? headPrior : torsoPrior * 0.94;
      const skin = skinCue(r, g, b);
      const borderFade = nx < 0.05 || nx > 0.95 || ny < 0.04 ? 0.22 : 1;

      const score = (colorDist * 0.56 + spatialPrior * 0.46 + skin * 0.34) * borderFade;
      prob[y * w + x] = clamp01((score - (cutoff - 0.16)) / 0.32);
    }
  }

  // 3. Apply user interactive +/- refine strokes directly in probability space
  if (options.refineStrokes && options.refineStrokes.length > 0) {
    const minSide = Math.min(w, h);
    for (const st of options.refineStrokes) {
      const cx = st.x * w;
      const cy = st.y * h;
      const rad = Math.max(4, st.radius * minSide);
      const radSq = rad * rad;
      const x0 = Math.max(0, Math.floor(cx - rad));
      const x1 = Math.min(w - 1, Math.ceil(cx + rad));
      const y0 = Math.max(0, Math.floor(cy - rad));
      const y1 = Math.min(h - 1, Math.ceil(cy + rad));
      const targetVal = st.keep ? 1 : 0;

      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dSq = dx * dx + dy * dy;
          if (dSq >= radSq) continue;
          const falloff = 1 - Math.sqrt(dSq) / rad;
          const wSmooth = falloff * falloff * (3 - 2 * falloff);
          const pIdx = y * w + x;
          prob[pIdx] = prob[pIdx] + (targetVal - prob[pIdx]) * Math.min(1, wSmooth * 1.15);
        }
      }
    }
  }

  // 4. Two-pass separable box smooth to eliminate speckle & smooth hair contour
  const tmp = new Float32Array(w * h);
  const radBlur = Math.max(1, Math.round(1 + (options.edgeFeather / 100) * 2.5));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      let cnt = 0;
      for (let k = -radBlur; k <= radBlur; k++) {
        const xx = x + k;
        if (xx >= 0 && xx < w) {
          acc += prob[y * w + xx];
          cnt++;
        }
      }
      tmp[y * w + x] = acc / cnt;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      let cnt = 0;
      for (let k = -radBlur; k <= radBlur; k++) {
        const yy = y + k;
        if (yy >= 0 && yy < h) {
          acc += tmp[yy * w + x];
          cnt++;
        }
      }
      const v = acc / cnt;
      const sharp = v < 0.5 ? 2 * v * v : 1 - 2 * (1 - v) * (1 - v);
      const finalA = clamp01(sharp * 0.72 + v * 0.28);
      const outIdx = (y * w + x) * 4;
      data[outIdx] = 255;
      data[outIdx + 1] = 255;
      data[outIdx + 2] = 255;
      data[outIdx + 3] = Math.round(finalA * 255);
    }
  }

  wCtx.putImageData(imgData, 0, 0);
  matteCache.set(source, { key: cacheKey, canvas: work });
  return work;
}

/**
 * Extracts a transparent-background foreground subject canvas ready to composite
 * onto a new backdrop or over Quote Card typography!
 */
export function extractSubjectForegroundCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  targetW: number,
  targetH: number,
  options: {
    threshold: number;
    edgeFeather: number;
    refineStrokes?: CutoutRefineStroke[];
    coverCrop?: boolean;
  }
): HTMLCanvasElement {
  const maskSmall = buildSubjectAlphaMaskCanvas(source, options);

  const fgCanvas = document.createElement("canvas");
  fgCanvas.width = targetW;
  fgCanvas.height = targetH;
  const fCtx = fgCanvas.getContext("2d")!;
  fCtx.imageSmoothingEnabled = true;
  fCtx.imageSmoothingQuality = "high";

  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  let dx = 0;
  let dy = 0;
  let dw = targetW;
  let dh = targetH;

  if (options.coverCrop && srcW > 0 && srcH > 0) {
    const sc = Math.max(targetW / srcW, targetH / srcH);
    dw = srcW * sc;
    dh = srcH * sc;
    dx = (targetW - dw) / 2;
    dy = (targetH - dh) / 2;
  }

  // Draw full subject image
  fCtx.drawImage(source, dx, dy, dw, dh);

  // Apply upscaled feathered matte via destination-in
  fCtx.save();
  fCtx.globalCompositeOperation = "destination-in";
  const blurPx = Math.max(1, (options.edgeFeather / 100) * (Math.min(targetW, targetH) * 0.01));
  fCtx.filter = `blur(${blurPx.toFixed(1)}px)`;
  fCtx.drawImage(maskSmall, dx, dy, dw, dh);
  fCtx.filter = "none";
  fCtx.restore();

  return fgCanvas;
}

function drawProceduralBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  backdropId: BackdropStyleId,
  originalCanvas: HTMLCanvasElement,
  customBackdropImg?: HTMLImageElement | null
): void {
  const minSide = Math.min(w, h);

  if (backdropId === "custom" && customBackdropImg) {
    const sw = customBackdropImg.naturalWidth || customBackdropImg.width;
    const sh = customBackdropImg.naturalHeight || customBackdropImg.height;
    if (sw > 0 && sh > 0) {
      const sc = Math.max(w / sw, h / sh);
      const dw = sw * sc;
      const dh = sh * sc;
      ctx.drawImage(customBackdropImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      return;
    }
  }

  if (backdropId === "dreamy_blur") {
    ctx.save();
    ctx.filter = `blur(${Math.max(8, Math.round(minSide * 0.032))}px) saturate(1.12)`;
    ctx.drawImage(originalCanvas, -w * 0.04, -h * 0.04, w * 1.08, h * 1.08);
    ctx.filter = "none";
    ctx.restore();
    return;
  }

  if (backdropId === "studio_dark") {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.36, minSide * 0.06, w * 0.5, h * 0.45, Math.max(w, h) * 0.78);
    g.addColorStop(0, "#353540");
    g.addColorStop(0.55, "#17171d");
    g.addColorStop(1, "#08080b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (backdropId === "studio_cream") {
    const g = ctx.createRadialGradient(w * 0.48, h * 0.32, minSide * 0.08, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
    g.addColorStop(0, "#fdf9f3");
    g.addColorStop(0.6, "#ede3d5");
    g.addColorStop(1, "#d8cab8");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (backdropId === "sunset_glow") {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#2d142c");
    g.addColorStop(0.35, "#801336");
    g.addColorStop(0.68, "#ee4540");
    g.addColorStop(1, "#ffbd69");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const sun = ctx.createRadialGradient(w * 0.72, h * 0.32, 0, w * 0.72, h * 0.32, minSide * 0.48);
    sun.addColorStop(0, "rgba(255, 245, 210, 0.82)");
    sun.addColorStop(0.45, "rgba(255, 178, 102, 0.38)");
    sun.addColorStop(1, "rgba(255, 178, 102, 0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (backdropId === "ocean_breeze") {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#7dd3fc");
    g.addColorStop(0.42, "#bae6fd");
    g.addColorStop(0.56, "#0284c7");
    g.addColorStop(0.84, "#0f766e");
    g.addColorStop(1, "#e7d5b8");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const mist = ctx.createRadialGradient(w * 0.25, h * 0.2, 0, w * 0.25, h * 0.2, minSide * 0.65);
    mist.addColorStop(0, "rgba(255, 255, 255, 0.5)");
    mist.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (backdropId === "neon_city") {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#0f172a");
    g.addColorStop(0.5, "#1e1b4b");
    g.addColorStop(1, "#3b0764");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const bokehLights = [
      { x: 0.16, y: 0.22, r: 0.14, c: "rgba(244, 63, 94, 0.42)" },
      { x: 0.82, y: 0.28, r: 0.16, c: "rgba(56, 189, 248, 0.38)" },
      { x: 0.22, y: 0.72, r: 0.12, c: "rgba(251, 191, 36, 0.35)" },
      { x: 0.78, y: 0.68, r: 0.15, c: "rgba(232, 121, 249, 0.35)" },
      { x: 0.5, y: 0.14, r: 0.1, c: "rgba(255, 255, 255, 0.24)" },
    ];
    for (const b of bokehLights) {
      const gx = b.x * w;
      const gy = b.y * h;
      const gr = b.r * minSide;
      const orb = ctx.createRadialGradient(gx, gy, gr * 0.1, gx, gy, gr);
      orb.addColorStop(0, b.c);
      orb.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Replaces the background behind the segmented subject with studio/scenic/custom backdrop
 * and optionally harmonizes ambient rim lighting on the subject.
 */
export function applySmartCutoutBackdrop(
  canvas: HTMLCanvasElement,
  cutout: CutoutConfig,
  customBackdropImg?: HTMLImageElement | null
): void {
  if (!cutout?.enabled || cutout.backdropId === "none") return;

  const w = canvas.width;
  const h = canvas.height;

  // Snapshot current graded portrait before replacing background
  const snapshot = document.createElement("canvas");
  snapshot.width = w;
  snapshot.height = h;
  snapshot.getContext("2d")!.drawImage(canvas, 0, 0);

  const fgCanvas = extractSubjectForegroundCanvas(snapshot, w, h, {
    threshold: cutout.threshold,
    edgeFeather: cutout.edgeFeather,
    refineStrokes: cutout.refineStrokes,
    coverCrop: false,
  });

  // Optional subtle ambient color harmonization on subject edge/tint
  if (cutout.subjectLightMatch > 0) {
    const preset = BACKDROP_PRESETS.find((b) => b.id === cutout.backdropId);
    if (preset) {
      const [ar, ag, ab] = preset.ambientRgb;
      const fCtx = fgCanvas.getContext("2d")!;
      fCtx.save();
      fCtx.globalCompositeOperation = "source-atop";
      fCtx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${((cutout.subjectLightMatch / 100) * 0.14).toFixed(3)})`;
      fCtx.fillRect(0, 0, w, h);
      fCtx.restore();
    }
  }

  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  drawProceduralBackdrop(ctx, w, h, cutout.backdropId, snapshot, customBackdropImg);

  // Subtle grounded shadow behind subject for realistic depth separation
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
  ctx.shadowBlur = Math.max(8, Math.round(Math.min(w, h) * 0.022));
  ctx.drawImage(fgCanvas, 0, 0);
  ctx.restore();
}
