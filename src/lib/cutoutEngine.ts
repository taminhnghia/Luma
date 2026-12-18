import type {
  BackdropStyleId,
  CutoutConfig,
  CutoutEffectId,
  CutoutRefineStroke,
} from "../types/studio";
import { BACKDROP_PRESETS } from "./filters";

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

interface NeuralMaskData {
  width: number;
  height: number;
  probs: Float32Array;
}

const neuralMaskCache = new WeakMap<HTMLImageElement | HTMLCanvasElement, NeuralMaskData>();
const neuralMaskPromises = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  Promise<NeuralMaskData | null>
>();

const matteCache = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  { key: string; canvas: HTMLCanvasElement }
>();

let segmenterPromise: Promise<import("@mediapipe/tasks-vision").ImageSegmenter | null> | null =
  null;

async function getNeuralSegmenter(): Promise<
  import("@mediapipe/tasks-vision").ImageSegmenter | null
> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      try {
        const visionMod = await import("@mediapipe/tasks-vision");
        const wasmFileset = await visionMod.FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm"
        );
        try {
          return await visionMod.ImageSegmenter.createFromOptions(wasmFileset, {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite",
              delegate: "GPU",
            },
            runningMode: "IMAGE",
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          // Graceful CPU delegate fallback for devices without WebGL2 GPU delegate
          return await visionMod.ImageSegmenter.createFromOptions(wasmFileset, {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite",
              delegate: "CPU",
            },
            runningMode: "IMAGE",
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        }
      } catch {
        return null;
      }
    })();
  }
  return segmenterPromise;
}

/**
 * Lazily runs real neural AI portrait segmentation (@mediapipe/tasks-vision Selfie Segmenter)
 * and caches the high-precision float confidence mask in a WeakMap for instant <2ms re-renders.
 */
export async function ensureAiPortraitMask(
  source: HTMLImageElement | HTMLCanvasElement
): Promise<boolean> {
  if (neuralMaskCache.has(source)) return true;

  let pending = neuralMaskPromises.get(source);
  if (!pending) {
    pending = (async () => {
      const segmenter = await getNeuralSegmenter();
      if (!segmenter) return null;

      try {
        const srcW =
          source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
        const srcH =
          source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
        if (srcW < 4 || srcH < 4) return null;

        // Downscale to crisp 384px max side for fast (<60ms) high-accuracy segmentation
        const maxSide = 384;
        const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
        const w = Math.max(32, Math.round(srcW * scale));
        const h = Math.max(32, Math.round(srcH * scale));
        const tmp = document.createElement("canvas");
        tmp.width = w;
        tmp.height = h;
        tmp.getContext("2d")!.drawImage(source, 0, 0, w, h);

        const result = segmenter.segment(tmp);
        const masks = result.confidenceMasks;
        if (!masks || masks.length === 0) {
          result.close();
          return null;
        }

        // Selfie segmenter outputs [background, person] or single person mask depending on model version
        const personMask = masks.length >= 2 ? masks[1] : masks[0];
        const raw = personMask.getAsFloat32Array();
        const probs = new Float32Array(raw.length);
        probs.set(raw);

        const maskData: NeuralMaskData = {
          width: personMask.width,
          height: personMask.height,
          probs,
        };
        result.close();

        // Sanity check: ensure mask isn't completely empty or completely solid
        let sum = 0;
        for (let i = 0; i < probs.length; i += 8) sum += probs[i];
        const avg = sum / (probs.length / 8);
        if (avg < 0.02 || avg > 0.985) {
          return null;
        }

        neuralMaskCache.set(source, maskData);
        matteCache.delete(source);
        return maskData;
      } catch {
        return null;
      }
    })();
    neuralMaskPromises.set(source, pending);
  }

  const resolved = await pending;
  return resolved !== null;
}

export function hasAiPortraitMask(source: HTMLImageElement | HTMLCanvasElement): boolean {
  return neuralMaskCache.has(source);
}

export function getAiPortraitMask(
  source: HTMLImageElement | HTMLCanvasElement
): NeuralMaskData | null {
  return neuralMaskCache.get(source) ?? null;
}

const hairMaskCache = new WeakMap<HTMLImageElement | HTMLCanvasElement, NeuralMaskData>();
const hairMaskPromises = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  Promise<NeuralMaskData | null>
>();
let hairSegmenterPromise: Promise<import("@mediapipe/tasks-vision").ImageSegmenter | null> | null =
  null;

async function getHairSegmenter(): Promise<
  import("@mediapipe/tasks-vision").ImageSegmenter | null
> {
  if (!hairSegmenterPromise) {
    hairSegmenterPromise = (async () => {
      try {
        const visionMod = await import("@mediapipe/tasks-vision");
        const wasmFileset = await visionMod.FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm"
        );
        try {
          return await visionMod.ImageSegmenter.createFromOptions(wasmFileset, {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/latest/hair_segmenter.tflite",
              delegate: "GPU",
            },
            runningMode: "IMAGE",
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          return await visionMod.ImageSegmenter.createFromOptions(wasmFileset, {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/latest/hair_segmenter.tflite",
              delegate: "CPU",
            },
            runningMode: "IMAGE",
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        }
      } catch {
        return null;
      }
    })();
  }
  return hairSegmenterPromise;
}

/**
 * Lazily runs MediaPipe neural Hair Segmentation (100% free client-side)
 * and caches a crisp hair probability mask for instant salon hair dye & gloss.
 */
export async function ensureAiHairMask(
  source: HTMLImageElement | HTMLCanvasElement
): Promise<boolean> {
  if (hairMaskCache.has(source)) return true;
  let pending = hairMaskPromises.get(source);
  if (!pending) {
    pending = (async () => {
      const segmenter = await getHairSegmenter();
      if (!segmenter) return null;
      try {
        const srcW =
          source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
        const srcH =
          source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
        if (srcW < 4 || srcH < 4) return null;

        const maxSide = 384;
        const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
        const w = Math.max(32, Math.round(srcW * scale));
        const h = Math.max(32, Math.round(srcH * scale));
        const tmp = document.createElement("canvas");
        tmp.width = w;
        tmp.height = h;
        tmp.getContext("2d")!.drawImage(source, 0, 0, w, h);

        const result = segmenter.segment(tmp);
        const masks = result.confidenceMasks;
        if (!masks || masks.length === 0) {
          result.close();
          return null;
        }
        // Hair segmenter outputs [background, hair]
        const hairMask = masks.length >= 2 ? masks[1] : masks[0];
        const raw = hairMask.getAsFloat32Array();
        const probs = new Float32Array(raw.length);
        probs.set(raw);
        const maskData: NeuralMaskData = {
          width: hairMask.width,
          height: hairMask.height,
          probs,
        };
        result.close();
        hairMaskCache.set(source, maskData);
        return maskData;
      } catch {
        return null;
      }
    })();
    hairMaskPromises.set(source, pending);
  }
  const resolved = await pending;
  return resolved !== null;
}

export function hasAiHairMask(source: HTMLImageElement | HTMLCanvasElement): boolean {
  return hairMaskCache.has(source);
}

export function getAiHairMask(
  source: HTMLImageElement | HTMLCanvasElement
): { width: number; height: number; probs: Float32Array } | null {
  return hairMaskCache.get(source) ?? null;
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

/**
 * Upgraded border-connected flood-fill fallback matte generator (used instantly
 * during the ~100ms while MediaPipe WASM warms up or if offline).
 */
function buildHeuristicFallbackMask(
  source: HTMLImageElement | HTMLCanvasElement,
  threshold: number
): NeuralMaskData {
  const srcW =
    source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH =
    source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  const maxWork = 192;
  const scale = Math.min(1, maxWork / Math.max(srcW, srcH));
  const w = Math.max(32, Math.round(srcW * scale));
  const h = Math.max(32, Math.round(srcH * scale));

  const work = document.createElement("canvas");
  work.width = w;
  work.height = h;
  const wCtx = work.getContext("2d", { willReadFrequently: true })!;
  wCtx.drawImage(source, 0, 0, w, h);
  const data = wCtx.getImageData(0, 0, w, h).data;

  // Sample border background color clusters
  const bgClusters: Array<[number, number, number]> = [];
  const stepX = Math.max(2, Math.floor(w / 14));
  const stepY = Math.max(2, Math.floor(h / 14));

  const tryAddCluster = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    for (const c of bgClusters) {
      const dr = r - c[0];
      const dg = g - c[1];
      const db = b - c[2];
      if (dr * dr + dg * dg + db * db < 620) return;
    }
    if (bgClusters.length < 12) bgClusters.push([r, g, b]);
  };

  for (let x = 0; x < w; x += stepX) tryAddCluster(x, 1);
  for (let y = 0; y < Math.round(h * 0.85); y += stepY) {
    tryAddCluster(1, y);
    tryAddCluster(w - 2, y);
  }

  // Border-connected BFS flood fill for cleaner background separation
  const bgReach = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0;
  let qTail = 0;
  const colorTolSq = Math.pow(34 + (50 - threshold) * 0.5, 2);

  const enqueue = (idx: number) => {
    if (bgReach[idx]) return;
    bgReach[idx] = 1;
    queue[qTail++] = idx;
  };
  for (let x = 0; x < w; x++) enqueue(x);
  for (let y = 0; y < Math.round(h * 0.85); y++) {
    enqueue(y * w);
    enqueue(y * w + (w - 1));
  }

  while (qHead < qTail) {
    const cur = queue[qHead++];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    const ci = cur * 4;
    const cr = data[ci];
    const cg = data[ci + 1];
    const cb = data[ci + 2];

    const neighbors = [
      cx > 0 ? cur - 1 : -1,
      cx < w - 1 ? cur + 1 : -1,
      cy > 0 ? cur - w : -1,
      cy < h - 1 ? cur + w : -1,
    ];
    for (let n = 0; n < 4; n++) {
      const nb = neighbors[n];
      if (nb < 0 || bgReach[nb]) continue;
      const ni = nb * 4;
      const nr = data[ni];
      const ng = data[ni + 1];
      const nbCol = data[ni + 2];
      // Don't flood into warm skin tones
      if (skinCue(nr, ng, nbCol) > 0.45) continue;
      const dr = nr - cr;
      const dg = ng - cg;
      const db = nbCol - cb;
      if (dr * dr + dg * dg + db * db < colorTolSq) {
        bgReach[nb] = 1;
        queue[qTail++] = nb;
      }
    }
  }

  const probs = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const pIdx = y * w + x;
      const idx = pIdx * 4;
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
      const colorDist = Math.min(1, Math.sqrt(minDistSq) / 70);
      const headDx = (nx - 0.5) / 0.28;
      const headDy = (ny - 0.36) / 0.27;
      const headPrior = Math.exp(-(headDx * headDx + headDy * headDy) * 1.15);
      const torsoW = 0.23 + Math.max(0, ny - 0.4) * 0.54;
      const torsoDx = (nx - 0.5) / torsoW;
      const torsoDy = ny < 0.42 ? (0.42 - ny) * 3.8 : 0;
      const torsoPrior = Math.exp(-(torsoDx * torsoDx + torsoDy * torsoDy));
      const prior = headPrior > torsoPrior * 0.94 ? headPrior : torsoPrior * 0.94;
      const skin = skinCue(r, g, b);

      const floodPenalty = bgReach[pIdx] ? 0.32 : 1.0;
      const rawScore = (colorDist * 0.5 + prior * 0.42 + skin * 0.35) * floodPenalty;
      probs[pIdx] = clamp01(rawScore);
    }
  }

  return { width: w, height: h, probs };
}

/**
 * Builds the final alpha mask canvas using the cached Neural AI Mask (when available)
 * or instant flood-fill fallback, applying threshold, interactive +/- refine strokes,
 * and smooth anti-aliased edge feathering.
 */
export function buildSubjectAlphaMaskCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  options: {
    threshold: number;   // 20..80
    edgeFeather: number; // 0..100
    refineStrokes?: CutoutRefineStroke[];
  }
): HTMLCanvasElement {
  const aiMask = neuralMaskCache.get(source);
  const strokeSig = options.refineStrokes
    ? options.refineStrokes.map((s) => `${s.id}:${s.keep ? 1 : 0}`).join(",")
    : "";
  const cacheKey = `${aiMask ? "ai" : "fb"}|${options.threshold}|${Math.round(
    options.edgeFeather / 4
  )}|${strokeSig}`;
  const cached = matteCache.get(source);
  if (cached && cached.key === cacheKey) {
    return cached.canvas;
  }

  const baseMask = aiMask ?? buildHeuristicFallbackMask(source, options.threshold);
  const w = baseMask.width;
  const h = baseMask.height;

  const prob = new Float32Array(w * h);
  // Adjust threshold around 0.5 (higher threshold = tighter mask / trims halo more)
  const cutoff = 0.5 + ((options.threshold - 50) / 50) * 0.32;
  const band = aiMask ? 0.16 : 0.24;

  for (let i = 0; i < prob.length; i++) {
    const p = baseMask.probs[i];
    const mapped = clamp01((p - (cutoff - band)) / (band * 2));
    // Smoothstep S-curve for clean hair/shoulder transitions without jagged stair-stepping
    prob[i] = mapped * mapped * (3 - 2 * mapped);
  }

  // Apply user interactive +/- refine brush strokes directly in mask space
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
          prob[pIdx] = prob[pIdx] + (targetVal - prob[pIdx]) * Math.min(1, wSmooth * 1.18);
        }
      }
    }
  }

  // Fast separable smoothing pass proportional to edgeFeather (keeps AI neural edges crisp!)
  const radBlur = aiMask
    ? Math.max(0, Math.round((options.edgeFeather / 100) * 2))
    : Math.max(1, Math.round(1 + (options.edgeFeather / 100) * 2.2));

  let finalProb = prob;
  if (radBlur > 0) {
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let acc = 0;
        let cnt = 0;
        for (let k = -radBlur; k <= radBlur; k++) {
          const xx = x + k;
          if (xx >= 0 && xx < w) {
            acc += prob[row + xx];
            cnt++;
          }
        }
        tmp[row + x] = acc / cnt;
      }
    }
    for (let y = 0; y < h; y++) {
      const row = y * w;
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
        out[row + x] = acc / cnt;
      }
    }
    finalProb = out;
  }

  const work = document.createElement("canvas");
  work.width = w;
  work.height = h;
  const wCtx = work.getContext("2d")!;
  const imgData = wCtx.createImageData(w, h);
  const outBytes = imgData.data;

  for (let i = 0; i < finalProb.length; i++) {
    const o = i * 4;
    outBytes[o] = 255;
    outBytes[o + 1] = 255;
    outBytes[o + 2] = 255;
    outBytes[o + 3] = Math.round(clamp01(finalProb[i]) * 255);
  }
  wCtx.putImageData(imgData, 0, 0);

  matteCache.set(source, { key: cacheKey, canvas: work });
  return work;
}

/**
 * Extracts a clean transparent-background foreground subject canvas ready to composite
 * onto transparent PNG, custom backdrops, sticker effects, or Quote Card depth mode.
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
    /** Optional original source element so neural mask cache hits cleanly */
    maskSource?: HTMLImageElement | HTMLCanvasElement;
  }
): HTMLCanvasElement {
  const maskSmall = buildSubjectAlphaMaskCanvas(options.maskSource ?? source, options);

  const fgCanvas = document.createElement("canvas");
  fgCanvas.width = targetW;
  fgCanvas.height = targetH;
  const fCtx = fgCanvas.getContext("2d")!;
  fCtx.imageSmoothingEnabled = true;
  fCtx.imageSmoothingQuality = "high";

  const srcW =
    source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH =
    source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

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

  fCtx.drawImage(source, dx, dy, dw, dh);

  fCtx.save();
  fCtx.globalCompositeOperation = "destination-in";
  const blurPx = Math.max(
    0.6,
    (options.edgeFeather / 100) * (Math.min(targetW, targetH) * 0.0055)
  );
  fCtx.filter = `blur(${blurPx.toFixed(1)}px)`;
  fCtx.drawImage(maskSmall, dx, dy, dw, dh);
  fCtx.filter = "none";
  fCtx.restore();

  return fgCanvas;
}

/**
 * Draws a subtle darkroom checkerboard grid to visually indicate pure alpha transparency
 * in preview mode (never drawn during PNG export!).
 */
function drawTransparencyCheckerboard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  const cell = Math.max(10, Math.round(Math.min(w, h) / 26));
  ctx.fillStyle = "#18181c";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#26262d";
  for (let y = 0; y < h; y += cell) {
    const rowShift = ((y / cell) | 0) % 2 === 0 ? 0 : cell;
    for (let x = rowShift; x < w; x += cell * 2) {
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

/**
 * Builds a crisp solid-color silhouette canvas from a transparent foreground subject
 * (used for die-cut sticker white border, neon rim outline, and studio halo).
 */
function buildSolidSilhouette(
  fgCanvas: HTMLCanvasElement,
  color: string
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = fgCanvas.width;
  c.height = fgCanvas.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(fgCanvas, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/**
 * Draws pro cutout visual effects directly behind the extracted subject.
 */
function drawCutoutSubjectEffect(
  ctx: CanvasRenderingContext2D,
  fgCanvas: HTMLCanvasElement,
  effect: CutoutEffectId
): void {
  const w = fgCanvas.width;
  const h = fgCanvas.height;
  const minSide = Math.min(w, h);

  if (effect === "sticker_white") {
    const strokePx = Math.max(4, Math.round(minSide * 0.016));
    const whiteSil = buildSolidSilhouette(fgCanvas, "#ffffff");
    const steps = 16;

    // Subtle elevation drop shadow beneath the die-cut sticker
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
    ctx.shadowBlur = Math.max(8, Math.round(minSide * 0.025));
    ctx.shadowOffsetY = Math.round(minSide * 0.01);
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      ctx.drawImage(whiteSil, Math.cos(ang) * strokePx, Math.sin(ang) * strokePx);
    }
    ctx.restore();

    // Clean crisp white inner ring pass without shadow mud
    ctx.save();
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      ctx.drawImage(whiteSil, Math.cos(ang) * strokePx, Math.sin(ang) * strokePx);
    }
    ctx.restore();
    return;
  }

  if (effect === "neon_rim") {
    const strokePx = Math.max(3, Math.round(minSide * 0.011));
    const roseSil = buildSolidSilhouette(fgCanvas, "#fb7185");
    const violetSil = buildSolidSilhouette(fgCanvas, "#a855f7");
    const coreSil = buildSolidSilhouette(fgCanvas, "#fff1f2");

    // Outer vivid neon bloom
    ctx.save();
    ctx.filter = `blur(${Math.max(6, Math.round(minSide * 0.022))}px)`;
    ctx.drawImage(roseSil, -strokePx * 1.4, -strokePx * 0.6);
    ctx.drawImage(violetSil, strokePx * 1.4, strokePx * 0.8);
    ctx.filter = "none";
    ctx.restore();

    // Tight glowing neon rim contour
    ctx.save();
    const steps = 12;
    ctx.shadowColor = "#f43f5e";
    ctx.shadowBlur = Math.max(8, Math.round(minSide * 0.018));
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      ctx.drawImage(coreSil, Math.cos(ang) * strokePx, Math.sin(ang) * strokePx);
    }
    ctx.restore();
    return;
  }

  if (effect === "drop_shadow") {
    const shadowSil = buildSolidSilhouette(fgCanvas, "rgba(0, 0, 0, 0.72)");
    ctx.save();
    ctx.filter = `blur(${Math.max(10, Math.round(minSide * 0.028))}px)`;
    ctx.drawImage(shadowSil, Math.round(minSide * 0.024), Math.round(minSide * 0.028));
    ctx.filter = "none";
    ctx.restore();
    return;
  }

  if (effect === "halo_glow") {
    const warmSil = buildSolidSilhouette(fgCanvas, "#fde68a");
    const roseSil = buildSolidSilhouette(fgCanvas, "#fda4af");
    ctx.save();
    ctx.filter = `blur(${Math.max(14, Math.round(minSide * 0.045))}px)`;
    ctx.globalAlpha = 0.78;
    ctx.drawImage(warmSil, 0, -Math.round(minSide * 0.01));
    ctx.globalAlpha = 0.45;
    ctx.drawImage(roseSil, 0, Math.round(minSide * 0.01));
    ctx.filter = "none";
    ctx.restore();
  }
}

function drawProceduralBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  backdropId: BackdropStyleId,
  originalCanvas: HTMLCanvasElement,
  customBackdropImg: HTMLImageElement | null | undefined,
  duotoneBg: boolean,
  isExport: boolean
): void {
  if (backdropId === "transparent") {
    if (!isExport) {
      drawTransparencyCheckerboard(ctx, w, h);
    }
    return;
  }

  ctx.save();
  if (duotoneBg) {
    ctx.filter = "grayscale(100%) contrast(1.08) brightness(0.84)";
  }

  const minSide = Math.min(w, h);

  if (backdropId === "none") {
    ctx.drawImage(originalCanvas, 0, 0, w, h);
    ctx.restore();
    return;
  }

  if (backdropId === "custom" && customBackdropImg) {
    const sw = customBackdropImg.naturalWidth || customBackdropImg.width;
    const sh = customBackdropImg.naturalHeight || customBackdropImg.height;
    if (sw > 0 && sh > 0) {
      const sc = Math.max(w / sw, h / sh);
      const dw = sw * sc;
      const dh = sh * sc;
      ctx.drawImage(customBackdropImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.restore();
      return;
    }
  }

  if (backdropId === "dreamy_blur") {
    const extraBlur = `blur(${Math.max(8, Math.round(minSide * 0.032))}px) saturate(1.12)`;
    ctx.filter = duotoneBg ? `grayscale(100%) ${extraBlur}` : extraBlur;
    ctx.drawImage(originalCanvas, -w * 0.04, -h * 0.04, w * 1.08, h * 1.08);
    ctx.restore();
    return;
  }

  if (backdropId === "studio_dark") {
    const g = ctx.createRadialGradient(
      w * 0.5,
      h * 0.36,
      minSide * 0.06,
      w * 0.5,
      h * 0.45,
      Math.max(w, h) * 0.78
    );
    g.addColorStop(0, "#353540");
    g.addColorStop(0.55, "#17171d");
    g.addColorStop(1, "#08080b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }

  if (backdropId === "studio_cream") {
    const g = ctx.createRadialGradient(
      w * 0.48,
      h * 0.32,
      minSide * 0.08,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.8
    );
    g.addColorStop(0, "#fdf9f3");
    g.addColorStop(0.6, "#ede3d5");
    g.addColorStop(1, "#d8cab8");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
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

    const sun = ctx.createRadialGradient(
      w * 0.72,
      h * 0.32,
      0,
      w * 0.72,
      h * 0.32,
      minSide * 0.48
    );
    sun.addColorStop(0, "rgba(255, 245, 210, 0.82)");
    sun.addColorStop(0.45, "rgba(255, 178, 102, 0.38)");
    sun.addColorStop(1, "rgba(255, 178, 102, 0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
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

    const mist = ctx.createRadialGradient(
      w * 0.25,
      h * 0.2,
      0,
      w * 0.25,
      h * 0.2,
      minSide * 0.65
    );
    mist.addColorStop(0, "rgba(255, 255, 255, 0.5)");
    mist.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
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
  ctx.restore();
}

/**
 * Replaces the background behind the neural-segmented subject with transparent PNG,
 * studio/scenic/custom backdrop, and pro cutout effects (sticker, neon rim, shadow, halo, B&W bg).
 */
export function applySmartCutoutBackdrop(
  canvas: HTMLCanvasElement,
  cutout: CutoutConfig,
  options?: {
    customBackdropImg?: HTMLImageElement | null;
    maskSource?: HTMLImageElement | HTMLCanvasElement;
    isExport?: boolean;
  }
): void {
  const effect: CutoutEffectId = cutout?.effect ?? "none";
  if (!cutout?.enabled) return;
  if (cutout.backdropId === "none" && effect === "none") return;

  const w = canvas.width;
  const h = canvas.height;
  const isExport = options?.isExport === true;

  const snapshot = document.createElement("canvas");
  snapshot.width = w;
  snapshot.height = h;
  snapshot.getContext("2d")!.drawImage(canvas, 0, 0);

  const fgCanvas = extractSubjectForegroundCanvas(snapshot, w, h, {
    threshold: cutout.threshold,
    edgeFeather: cutout.edgeFeather,
    refineStrokes: cutout.refineStrokes,
    coverCrop: false,
    maskSource: options?.maskSource ?? snapshot,
  });

  // Harmonize ambient lighting on subject when placing on a colored studio/scenic backdrop
  if (
    cutout.subjectLightMatch > 0 &&
    cutout.backdropId !== "transparent" &&
    cutout.backdropId !== "none"
  ) {
    const preset = BACKDROP_PRESETS.find((b) => b.id === cutout.backdropId);
    if (preset) {
      const [ar, ag, ab] = preset.ambientRgb;
      const fCtx = fgCanvas.getContext("2d")!;
      fCtx.save();
      fCtx.globalCompositeOperation = "source-atop";
      fCtx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${(
        (cutout.subjectLightMatch / 100) *
        0.13
      ).toFixed(3)})`;
      fCtx.fillRect(0, 0, w, h);
      fCtx.restore();
    }
  }

  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);

  // 1. Draw backdrop (or checkerboard in preview / pure alpha in export)
  drawProceduralBackdrop(
    ctx,
    w,
    h,
    cutout.backdropId,
    snapshot,
    options?.customBackdropImg,
    effect === "duotone_bg",
    isExport
  );

  // 2. Draw pro cutout subject effect behind foreground
  if (effect !== "none" && effect !== "duotone_bg") {
    drawCutoutSubjectEffect(ctx, fgCanvas, effect);
  }

  // 3. Draw crisp extracted foreground subject
  ctx.save();
  if (effect === "none" && cutout.backdropId !== "transparent" && cutout.backdropId !== "none") {
    ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
    ctx.shadowBlur = Math.max(6, Math.round(Math.min(w, h) * 0.018));
  }
  ctx.drawImage(fgCanvas, 0, 0);
  ctx.restore();
}
