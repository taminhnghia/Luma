import type { BeautyConfig, RetouchStroke } from "../types/studio";
import { applySmartCutoutBackdrop, getAiHairMask, getAiPortraitMask } from "./cutoutEngine";
import { HAIR_TONE_PRESETS, LIP_TONE_PRESETS, getFilterById } from "./filters";
import {
  applyFullMakeupOverlay,
  applySkyAndSunbeams,
  drawDoodlesAndStickers,
} from "./makeupAndSkyEngine";
import {
  applyArtisticStyle,
  applyCropAndTransform,
  applyHslToRgb,
  applyWatermarkFrame,
  buildToneCurveLut,
  hasActiveCropTransform,
  hasActiveHsl,
  hasActiveToneCurve,
} from "./proStudioEngine";
import { applyMultiPointReshape, hasActiveReshape } from "./reshapeEngine";

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Fast skin-tone probability in YCbCr color space (0..1) with smooth edges.
 * Ensures skin smoothing, brightening, and rosy glow target human skin naturally
 * while keeping hair, eyes, clothing, and background crisp.
 */
function computeSkinMask(r: number, g: number, b: number): number {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

  // Classic calibrated East/Southeast Asian & universal skin ellipse in Cb/Cr
  const dCb = (cb - 104) / 24;
  const dCr = (cr - 151) / 22;
  const distSq = dCb * dCb + dCr * dCr;
  if (distSq >= 1.65) return 0;

  // Avoid near-black shadows (eyes, lashes, dark hair) & blown-out white
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (y < 42 || y > 248) return 0;

  const lumaWeight = y < 75 ? (y - 42) / 33 : y > 228 ? (248 - y) / 20 : 1;
  const chromaWeight = Math.max(0, 1 - distSq / 1.65);
  return chromaWeight * chromaWeight * lumaWeight;
}

/**
 * Soft lip-chroma mask for natural virtual lip tint (targets rosy/reddish lip hues
 * while avoiding yellow skin and dark shadows).
 */
function computeLipMask(r: number, g: number, b: number): number {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (y < 48 || y > 215) return 0;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  // Lips sit noticeably redder (higher Cr) than cheek skin
  if (cr < 154 || cb > 128 || r < g * 1.18) return 0;
  const redStrength = Math.min(1, (cr - 154) / 24);
  const ratioStrength = Math.min(1, (r / Math.max(1, g) - 1.18) / 0.32);
  const lumaWeight = y < 80 ? (y - 48) / 32 : y > 185 ? (215 - y) / 30 : 1;
  return redStrength * ratioStrength * lumaWeight;
}

/**
 * Bright neutral/warm mouth-highlight mask for gentle teeth whitening.
 */
function computeTeethMask(r: number, g: number, b: number): number {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (y < 150 || y > 245) return 0;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
  // Teeth are bright, low-saturation, slightly warm (R >= G >= B)
  if (sat > 0.24 || r < b + 4 || g < b) return 0;
  const satW = 1 - sat / 0.24;
  const lumaW = Math.min(1, (y - 150) / 40);
  return satW * lumaW;
}

/**
 * Interactive touch-retouch brush strokes:
 * - heal: Seamless annular-ring skin healing for acne/blemish removal
 * - erase: Directional outer-perimeter patch fill to dissolve background distractions
 * - brighten: Soft radial radiance lift for under-eyes or cheekbones
 */
function applyRetouchStrokes(
  canvas: HTMLCanvasElement,
  strokes: RetouchStroke[]
): void {
  if (!strokes || strokes.length === 0) return;
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const minSide = Math.min(w, h);

  for (const stroke of strokes) {
    const cx = Math.round(stroke.x * w);
    const cy = Math.round(stroke.y * h);
    const rad = Math.max(4, Math.round(stroke.radius * minSide));
    const radSq = rad * rad;

    const x0 = Math.max(0, cx - rad);
    const x1 = Math.min(w - 1, cx + rad);
    const y0 = Math.max(0, cy - rad);
    const y1 = Math.min(h - 1, cy + rad);

    if (stroke.mode === "brighten") {
      const liftMax = 28 * stroke.strength;
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dSq = dx * dx + dy * dy;
          if (dSq >= radSq) continue;
          const falloff = 1 - Math.sqrt(dSq) / rad;
          const smoothW = falloff * falloff * (3 - 2 * falloff);
          const idx = (y * w + x) * 4;
          const lift = liftMax * smoothW;
          data[idx] = clamp255(data[idx] + lift);
          data[idx + 1] = clamp255(data[idx + 1] + lift);
          data[idx + 2] = clamp255(data[idx + 2] + lift * 1.03);
        }
      }
      continue;
    }

    // Sample clean surrounding ring around the tapped spot
    const ringInner = stroke.mode === "erase" ? rad * 1.18 : rad * 1.12;
    const ringOuter = stroke.mode === "erase" ? rad * 1.75 : rad * 1.55;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let ringCount = 0;
    const samples = 24;

    for (let s = 0; s < samples; s++) {
      const angle = (s / samples) * Math.PI * 2;
      for (const rr of [ringInner, ringOuter]) {
        const sx = Math.max(0, Math.min(w - 1, Math.round(cx + Math.cos(angle) * rr)));
        const sy = Math.max(0, Math.min(h - 1, Math.round(cy + Math.sin(angle) * rr)));
        const si = (sy * w + sx) * 4;
        sumR += data[si];
        sumG += data[si + 1];
        sumB += data[si + 2];
        ringCount++;
      }
    }
    if (ringCount === 0) continue;
    const avgR = sumR / ringCount;
    const avgG = sumG / ringCount;
    const avgB = sumB / ringCount;

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dSq = dx * dx + dy * dy;
        if (dSq >= radSq) continue;
        const dist = Math.sqrt(dSq);
        const normD = dist / rad;
        const falloff = 1 - normD;
        const wBlend = falloff * falloff * (3 - 2 * falloff) * stroke.strength;

        // Also pull directional boundary pixel on the opposite side for cleaner texture matching
        const dirAngle = Math.atan2(dy, dx);
        const sampleDist = rad * (stroke.mode === "erase" ? 1.35 : 1.2);
        const px = Math.max(0, Math.min(w - 1, Math.round(cx + Math.cos(dirAngle) * sampleDist)));
        const py = Math.max(0, Math.min(h - 1, Math.round(cy + Math.sin(dirAngle) * sampleDist)));
        const pi = (py * w + px) * 4;

        const targetR = avgR * 0.52 + data[pi] * 0.48;
        const targetG = avgG * 0.52 + data[pi + 1] * 0.48;
        const targetB = avgB * 0.52 + data[pi + 2] * 0.48;

        const idx = (y * w + x) * 4;
        data[idx] = clamp255(data[idx] + (targetR - data[idx]) * wBlend);
        data[idx + 1] = clamp255(data[idx + 1] + (targetG - data[idx + 1]) * wBlend);
        data[idx + 2] = clamp255(data[idx + 2] + (targetB - data[idx + 2]) * wBlend);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Optical Portrait Depth-of-Field Bokeh Blur centered on the subject's face.
 */
function applyPortraitBokeh(canvas: HTMLCanvasElement, config: BeautyConfig): void {
  if (config.portraitBokeh <= 0) return;
  const w = canvas.width;
  const h = canvas.height;
  const minSide = Math.min(w, h);
  const blurPx = Math.max(2, (config.portraitBokeh / 100) * (minSide * 0.022));

  // Build blurred background copy
  const blurCanvas = document.createElement("canvas");
  blurCanvas.width = w;
  blurCanvas.height = h;
  const bCtx = blurCanvas.getContext("2d")!;
  bCtx.filter = `blur(${blurPx.toFixed(1)}px)`;
  bCtx.drawImage(canvas, 0, 0);
  bCtx.filter = "none";

  // Cut a soft feathered oval focus window around the subject so the face stays razor sharp
  const fx = config.bokehFocusX * w;
  const fy = config.bokehFocusY * h;
  const focusRad = minSide * 0.34;

  bCtx.save();
  bCtx.globalCompositeOperation = "destination-out";
  bCtx.translate(fx, fy);
  bCtx.scale(1, 1.28);
  const maskGrad = bCtx.createRadialGradient(0, 0, focusRad * 0.45, 0, 0, focusRad * 1.48);
  maskGrad.addColorStop(0, "rgba(0,0,0,1)");
  maskGrad.addColorStop(0.58, "rgba(0,0,0,0.88)");
  maskGrad.addColorStop(1, "rgba(0,0,0,0)");
  bCtx.fillStyle = maskGrad;
  bCtx.beginPath();
  bCtx.arc(0, 0, focusRad * 1.5, 0, Math.PI * 2);
  bCtx.fill();
  bCtx.restore();

  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(blurCanvas, 0, 0);
}

/**
 * Soft directional Studio Relighting key light to sculpt facial dimension.
 */
function applyStudioRelight(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: BeautyConfig
): void {
  if (config.relightMode === "none" || config.relightIntensity <= 0) return;
  const alpha = (config.relightIntensity / 100) * 0.36;
  ctx.save();
  ctx.globalCompositeOperation = "screen";

  if (config.relightMode === "left") {
    const g = ctx.createRadialGradient(w * 0.06, h * 0.32, 0, w * 0.14, h * 0.38, w * 0.85);
    g.addColorStop(0, `rgba(255, 245, 232, ${alpha.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(255, 238, 220, ${(alpha * 0.35).toFixed(3)})`);
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (config.relightMode === "right") {
    const g = ctx.createRadialGradient(w * 0.94, h * 0.32, 0, w * 0.86, h * 0.38, w * 0.85);
    g.addColorStop(0, `rgba(255, 245, 232, ${alpha.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(255, 238, 220, ${(alpha * 0.35).toFixed(3)})`);
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (config.relightMode === "front") {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.42, Math.min(w, h) * 0.65);
    g.addColorStop(0, `rgba(255, 250, 248, ${(alpha * 0.88).toFixed(3)})`);
    g.addColorStop(0.6, `rgba(255, 246, 240, ${(alpha * 0.28).toFixed(3)})`);
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (config.relightMode === "sunset") {
    const g = ctx.createRadialGradient(w * 0.85, h * 0.16, 0, w * 0.72, h * 0.25, w * 0.95);
    g.addColorStop(0, `rgba(255, 178, 102, ${(alpha * 1.15).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(244, 114, 128, ${(alpha * 0.48).toFixed(3)})`);
    g.addColorStop(1, "rgba(255, 180, 120, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}

/**
 * Progressive high-quality canvas upscale (1x, 2x, or 4x) capped for memory safety
 * while achieving crisp 2K / 4K export resolution.
 */
export function buildUpscaledSourceCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  scale: 1 | 2 | 4,
  maxLongEdge: number
): HTMLCanvasElement {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  const rawTargetW = Math.round(srcW * scale);
  const rawTargetH = Math.round(srcH * scale);
  const longest = Math.max(rawTargetW, rawTargetH);
  const ratio = longest > maxLongEdge ? maxLongEdge / longest : 1;
  const targetW = Math.max(2, Math.round(rawTargetW * ratio));
  const targetH = Math.max(2, Math.round(rawTargetH * ratio));

  // If upscaling > 1.5x, perform progressive two-stage high-quality bicubic resize
  // to reduce ringing and preserve smooth facial contours.
  let current: HTMLImageElement | HTMLCanvasElement = source;
  let curW = srcW;
  let curH = srcH;

  if (targetW > srcW * 1.6) {
    const midW = Math.round((srcW + targetW) * 0.52);
    const midH = Math.round((srcH + targetH) * 0.52);
    const midCanvas = document.createElement("canvas");
    midCanvas.width = midW;
    midCanvas.height = midH;
    const midCtx = midCanvas.getContext("2d", { willReadFrequently: true })!;
    midCtx.imageSmoothingEnabled = true;
    midCtx.imageSmoothingQuality = "high";
    midCtx.drawImage(current, 0, 0, midW, midH);
    current = midCanvas;
    curW = midW;
    curH = midH;
  }

  const outCanvas = document.createElement("canvas");
  outCanvas.width = targetW;
  outCanvas.height = targetH;
  const outCtx = outCanvas.getContext("2d", { willReadFrequently: true })!;
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = "high";
  outCtx.drawImage(current, 0, 0, curW, curH, 0, 0, targetW, targetH);

  return outCanvas;
}

/**
 * Subtle portrait slimming warp centered cleanly in the upper-middle portrait zone.
 */
function applyGentleSlimWarp(canvas: HTMLCanvasElement, amount: number): void {
  if (amount <= 0) return;
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;

  const srcData = ctx.getImageData(0, 0, w, h);
  const dstData = ctx.createImageData(w, h);
  const src = srcData.data;
  const dst = dstData.data;

  const cx = w * 0.5;
  const cy = h * 0.44;
  const rx = w * 0.34;
  const ry = h * 0.28;
  const strength = (amount / 100) * 0.14;

  for (let y = 0; y < h; y++) {
    const dy = (y - cy) / ry;
    const dySq = dy * dy;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (dySq >= 1) {
        dst[idx] = src[idx];
        dst[idx + 1] = src[idx + 1];
        dst[idx + 2] = src[idx + 2];
        dst[idx + 3] = src[idx + 3];
        continue;
      }

      const dx = (x - cx) / rx;
      const distSq = dx * dx + dySq;
      if (distSq >= 1) {
        dst[idx] = src[idx];
        dst[idx + 1] = src[idx + 1];
        dst[idx + 2] = src[idx + 2];
        dst[idx + 3] = src[idx + 3];
        continue;
      }

      // Smooth cosine inward pinch
      const falloff = (1 - distSq) * (1 - distSq);
      const sx = x + (x - cx) * strength * falloff;
      const sxClamped = sx < 0 ? 0 : sx > w - 1.001 ? w - 1.001 : sx;
      const x0 = sxClamped | 0;
      const fx = sxClamped - x0;
      const i0 = (y * w + x0) * 4;
      const i1 = i0 + 4;

      dst[idx] = src[i0] + (src[i1] - src[i0]) * fx;
      dst[idx + 1] = src[i0 + 1] + (src[i1 + 1] - src[i0 + 1]) * fx;
      dst[idx + 2] = src[i0 + 2] + (src[i1 + 2] - src[i0 + 2]) * fx;
      dst[idx + 3] = 255;
    }
  }

  ctx.putImageData(dstData, 0, 0);
}

/**
 * Draws B52 / Analog visual effects (light leak, bokeh, sparkle, film date, CCD)
 */
function drawEffectOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: BeautyConfig
): void {
  const fx = config.effectOverlay;
  if (fx === "none") return;

  ctx.save();
  if (fx === "sunleak") {
    ctx.globalCompositeOperation = "screen";
    const g1 = ctx.createRadialGradient(w * 0.08, h * 0.14, 0, w * 0.12, h * 0.2, w * 0.85);
    g1.addColorStop(0, "rgba(255, 145, 77, 0.52)");
    g1.addColorStop(0.35, "rgba(244, 63, 94, 0.24)");
    g1.addColorStop(1, "rgba(255, 190, 120, 0)");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(w * 0.94, h * 0.86, 0, w * 0.9, h * 0.85, w * 0.55);
    g2.addColorStop(0, "rgba(253, 224, 71, 0.34)");
    g2.addColorStop(1, "rgba(253, 224, 71, 0)");
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  } else if (fx === "bokeh") {
    ctx.globalCompositeOperation = "screen";
    const orbs = [
      { x: 0.14, y: 0.18, r: 0.11, c: "rgba(255, 226, 173, 0.34)" },
      { x: 0.84, y: 0.15, r: 0.14, c: "rgba(253, 164, 175, 0.28)" },
      { x: 0.78, y: 0.72, r: 0.1, c: "rgba(254, 240, 138, 0.28)" },
      { x: 0.22, y: 0.82, r: 0.12, c: "rgba(249, 168, 212, 0.24)" },
      { x: 0.52, y: 0.1, r: 0.07, c: "rgba(255, 255, 255, 0.26)" },
      { x: 0.9, y: 0.45, r: 0.08, c: "rgba(186, 230, 253, 0.22)" },
    ];
    const minSide = Math.min(w, h);
    for (const o of orbs) {
      const gx = o.x * w;
      const gy = o.y * h;
      const gr = o.r * minSide;
      const grad = ctx.createRadialGradient(gx, gy, gr * 0.1, gx, gy, gr);
      grad.addColorStop(0, o.c);
      grad.addColorStop(0.72, o.c.replace(/[\d.]+\)$/, "0.08)"));
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (fx === "sparkle") {
    ctx.globalCompositeOperation = "screen";
    const stars = [
      { x: 0.16, y: 0.2, s: 0.036 },
      { x: 0.82, y: 0.24, s: 0.044 },
      { x: 0.74, y: 0.76, s: 0.032 },
      { x: 0.24, y: 0.68, s: 0.028 },
      { x: 0.62, y: 0.14, s: 0.024 },
      { x: 0.88, y: 0.54, s: 0.026 },
    ];
    const minSide = Math.min(w, h);
    for (const st of stars) {
      const x = st.x * w;
      const y = st.y * h;
      const r = st.s * minSide;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 1.4);
      glow.addColorStop(0, "rgba(255, 255, 255, 0.85)");
      glow.addColorStop(0.4, "rgba(254, 240, 138, 0.35)");
      glow.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
      ctx.lineWidth = Math.max(1.2, minSide * 0.0028);
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r);
      ctx.lineTo(x, y + r);
      ctx.stroke();
    }
  } else if (fx === "filmdate" || fx === "ccd") {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const stamp = `'${yy} ${mm} ${dd}`;
    const fontSize = Math.max(14, Math.round(Math.min(w, h) * 0.034));

    if (fx === "ccd") {
      // Subtle CCD digicam corner brackets & REC indicator
      const pad = Math.round(Math.min(w, h) * 0.045);
      const arm = Math.round(Math.min(w, h) * 0.04);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.0025);
      // Top-left
      ctx.beginPath();
      ctx.moveTo(pad, pad + arm);
      ctx.lineTo(pad, pad);
      ctx.lineTo(pad + arm, pad);
      // Top-right
      ctx.moveTo(w - pad - arm, pad);
      ctx.lineTo(w - pad, pad);
      ctx.lineTo(w - pad, pad + arm);
      // Bottom-left
      ctx.moveTo(pad, h - pad - arm);
      ctx.lineTo(pad, h - pad);
      ctx.lineTo(pad + arm, h - pad);
      // Bottom-right
      ctx.moveTo(w - pad - arm, h - pad);
      ctx.lineTo(w - pad, h - pad);
      ctx.lineTo(w - pad, h - pad - arm);
      ctx.stroke();

      ctx.font = `600 ${Math.round(fontSize * 0.72)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 4;
      ctx.fillText("CCD · AUTO", pad + arm * 0.35, pad + fontSize * 0.95);
    }

    ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.shadowColor = "rgba(255, 90, 0, 0.78)";
    ctx.shadowBlur = Math.max(4, fontSize * 0.3);
    ctx.fillStyle = "#ff9d42";
    ctx.fillText(stamp, w - Math.round(w * 0.055), h - Math.round(h * 0.048));
  }
  ctx.restore();
}

/**
 * Wraps the processed canvas with an optional Locket, Polaroid, Film35, or Minimal frame
 * and renders any caption cleanly.
 */
function applyFrameAndCaption(
  innerCanvas: HTMLCanvasElement,
  config: BeautyConfig
): HTMLCanvasElement {
  const w = innerCanvas.width;
  const h = innerCanvas.height;
  const frame = config.frameStyle;
  const caption = config.captionOverlay.trim();

  if (frame === "none" && !caption) {
    return innerCanvas;
  }

  if (frame === "none" && caption) {
    const ctx = innerCanvas.getContext("2d")!;
    drawCaptionPillOnPhoto(ctx, w, h, caption);
    return innerCanvas;
  }

  const out = document.createElement("canvas");
  const minSide = Math.min(w, h);

  if (frame === "polaroid") {
    const padX = Math.round(minSide * 0.058);
    const padTop = Math.round(minSide * 0.058);
    const padBottom = Math.round(minSide * 0.21);
    out.width = w + padX * 2;
    out.height = h + padTop + padBottom;
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#faf8f5";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(innerCanvas, padX, padTop);

    ctx.strokeStyle = "rgba(0,0,0,0.06)";
    ctx.lineWidth = Math.max(1, minSide * 0.002);
    ctx.strokeRect(padX, padTop, w, h);

    const label = caption || "LumaSnap Moment";
    const fontSize = Math.max(16, Math.round(minSide * 0.04));
    ctx.fillStyle = "#27272a";
    ctx.font = `500 ${fontSize}px "Outfit", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, out.width / 2, padTop + h + padBottom * 0.44, w);

    const now = new Date();
    const dateStr = `${String(now.getDate()).padStart(2, "0")}.${String(now.getMonth() + 1).padStart(2, "0")}.${now.getFullYear()}`;
    ctx.fillStyle = "#71717a";
    ctx.font = `500 ${Math.max(11, Math.round(fontSize * 0.56))}px "JetBrains Mono", monospace`;
    ctx.fillText(dateStr, out.width / 2, padTop + h + padBottom * 0.74);
    return out;
  }

  if (frame === "locket") {
    const pad = Math.round(minSide * 0.05);
    out.width = w + pad * 2;
    out.height = h + pad * 2;
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#09090b";
    ctx.fillRect(0, 0, out.width, out.height);

    const radius = Math.round(minSide * 0.095);
    ctx.save();
    roundRectPath(ctx, pad, pad, w, h, radius);
    ctx.clip();
    ctx.drawImage(innerCanvas, pad, pad);
    if (caption) {
      drawCaptionPillOnPhoto(ctx, w, h, caption, pad, pad);
    }
    ctx.restore();

    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = Math.max(2, Math.round(minSide * 0.004));
    roundRectPath(ctx, pad, pad, w, h, radius);
    ctx.stroke();
    return out;
  }

  if (frame === "film35") {
    const padX = Math.round(minSide * 0.05);
    const padY = Math.round(minSide * 0.085);
    out.width = w + padX * 2;
    out.height = h + padY * 2;
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#0b0b0d";
    ctx.fillRect(0, 0, out.width, out.height);

    // Subtle film sprocket marks top & bottom
    const holeW = Math.round(minSide * 0.036);
    const holeH = Math.round(padY * 0.34);
    const step = Math.round(minSide * 0.088);
    ctx.fillStyle = "#27272a";
    for (let x = padX; x < out.width - padX - holeW; x += step) {
      roundRectPath(ctx, x, Math.round(padY * 0.24), holeW, holeH, 3);
      ctx.fill();
      roundRectPath(ctx, x, out.height - Math.round(padY * 0.58), holeW, holeH, 3);
      ctx.fill();
    }

    ctx.drawImage(innerCanvas, padX, padY);
    if (caption) {
      drawCaptionPillOnPhoto(ctx, w, h, caption, padX, padY);
    }
    return out;
  }

  // Minimal museum gallery border
  const pad = Math.round(minSide * 0.065);
  out.width = w + pad * 2;
  out.height = h + pad * 2;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#f4f4f5";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(innerCanvas, pad, pad);
  if (caption) {
    drawCaptionPillOnPhoto(ctx, w, h, caption, pad, pad);
  }
  return out;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCaptionPillOnPhoto(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  caption: string,
  offsetX = 0,
  offsetY = 0
): void {
  const minSide = Math.min(w, h);
  const fontSize = Math.max(14, Math.round(minSide * 0.038));
  ctx.save();
  ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  const textW = Math.min(w * 0.84, ctx.measureText(caption).width);
  const padX = Math.round(fontSize * 0.85);
  const padY = Math.round(fontSize * 0.48);
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;
  const bx = offsetX + (w - boxW) / 2;
  const by = offsetY + h - boxH - Math.round(minSide * 0.055);

  ctx.fillStyle = "rgba(9, 9, 11, 0.72)";
  roundRectPath(ctx, bx, by, boxW, boxH, Math.round(boxH * 0.45));
  ctx.fill();

  ctx.fillStyle = "#fafafa";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(caption, offsetX + w / 2, by + boxH / 2 + 1, w * 0.84);
  ctx.restore();
}

export interface RenderOptions {
  /**
   * "fast": 480px ultra-low-latency drag preview (<8ms on mobile)
   * "preview": 760px crisp settled preview
   * "export": full 1x / 2x / 4x 4K export
   */
  mode: "fast" | "preview" | "export";
  /** Optional loaded custom backdrop image when cutout.backdropId === "custom" */
  customBackdropImg?: HTMLImageElement | null;
}

// Per-source WeakMap caches so dragging sliders avoids reallocating or re-blurring pixels every frame
const scaledSourceCache = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  { maxEdge: number; canvas: HTMLCanvasElement }
>();

const smoothLayerCache = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  { sig: string; data: Uint8ClampedArray }
>();

/**
 * Primary high-speed beauty, multi-point reshape, smart cutout & super-resolution pipeline.
 * Runs fully client-side with multi-tier caching + GPU-accelerated blur passes for instant mobile feedback.
 */
export function renderBeautyCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  config: BeautyConfig,
  options: RenderOptions = { mode: "preview" }
): HTMLCanvasElement {
  const maxLongEdge =
    options.mode === "fast"
      ? 480
      : options.mode === "preview"
      ? config.superResScale > 1
        ? 820
        : 720
      : config.superResScale === 4
      ? 3840
      : config.superResScale === 2
      ? 2560
      : 2048;

  const scale = options.mode === "export" ? config.superResScale : 1;

  let baseCanvas: HTMLCanvasElement;
  if (options.mode !== "export") {
    let cachedBase = scaledSourceCache.get(source);
    if (!cachedBase || cachedBase.maxEdge !== maxLongEdge) {
      cachedBase = {
        maxEdge: maxLongEdge,
        canvas: buildUpscaledSourceCanvas(source, 1, maxLongEdge),
      };
      scaledSourceCache.set(source, cachedBase);
    }
    // Clone cheaply via single GPU blit from already-downscaled buffer
    baseCanvas = document.createElement("canvas");
    baseCanvas.width = cachedBase.canvas.width;
    baseCanvas.height = cachedBase.canvas.height;
    baseCanvas.getContext("2d", { willReadFrequently: true })!.drawImage(cachedBase.canvas, 0, 0);
  } else {
    baseCanvas = buildUpscaledSourceCanvas(source, scale, maxLongEdge);
  }

  const hasCropChange = hasActiveCropTransform(config.crop);
  if (hasCropChange) {
    baseCanvas = applyCropAndTransform(baseCanvas, config.crop);
  }

  const w = baseCanvas.width;
  const h = baseCanvas.height;

  const hasGeometryChanges =
    hasCropChange ||
    (config.retouchStrokes && config.retouchStrokes.length > 0) ||
    config.slimFace > 0 ||
    hasActiveReshape(config.reshape);

  // Apply interactive touch retouch brush strokes (Spot Heal, Erase, Brighten) before global tone passes
  if (config.retouchStrokes && config.retouchStrokes.length > 0) {
    applyRetouchStrokes(baseCanvas, config.retouchStrokes);
  }

  // Optional gentle portrait slimming warp before skin pass
  if (config.slimFace > 0) {
    applyGentleSlimWarp(baseCanvas, config.slimFace);
  }

  const portraitMask = getAiPortraitMask(source);

  // Multi-point face & body reshape (V-line jaw, nose slim, eye enlarge, lip plump, waist/shoulder, leg stretch)
  // Background-safe mode uses MediaPipe portrait mask to keep walls straight!
  if (hasActiveReshape(config.reshape)) {
    applyMultiPointReshape(baseCanvas, config.reshape, portraitMask);
  }

  const ctx = baseCanvas.getContext("2d", { willReadFrequently: true })!;
  const origImage = ctx.getImageData(0, 0, w, h);
  const data = origImage.data;

  // Build fast GPU-blurred soft layer for frequency-separation skin smoothing, blemish soft,
  // denoise, wrinkle softening, and detail unsharp masking — cached across tone/filter drags!
  const needsSmoothPass =
    config.skinSmooth > 0 ||
    config.blemishSoft > 0 ||
    (config.darkCircleRemove ?? 0) > 0 ||
    (config.wrinkleSmooth ?? 0) > 0 ||
    (config.evenSkinTone ?? 0) > 0 ||
    config.denoise > 0 ||
    config.eyeSharp > 0 ||
    config.clarity > 0 ||
    config.superResScale > 1;

  let smoothData: Uint8ClampedArray | null = null;
  if (needsSmoothPass) {
    const blurRadius = Math.max(
      1.5,
      (Math.min(w, h) / 480) * (1.7 + (config.skinSmooth / 100) * 3.2 + (config.denoise / 100) * 1.3)
    );
    const radiusBucket = Math.round(blurRadius * 2) / 2;
    const blurSig = `${w}x${h}|${radiusBucket}`;

    if (options.mode !== "export" && !hasGeometryChanges) {
      const cachedBlur = smoothLayerCache.get(source);
      if (cachedBlur && cachedBlur.sig === blurSig) {
        smoothData = cachedBlur.data;
      }
    }

    if (!smoothData) {
      const smoothCanvas = document.createElement("canvas");
      smoothCanvas.width = w;
      smoothCanvas.height = h;
      const sCtx = smoothCanvas.getContext("2d", { willReadFrequently: true })!;
      sCtx.filter = `blur(${radiusBucket.toFixed(1)}px)`;
      sCtx.drawImage(baseCanvas, 0, 0);
      sCtx.filter = "none";
      smoothData = sCtx.getImageData(0, 0, w, h).data;

      if (options.mode !== "export" && !hasGeometryChanges) {
        smoothLayerCache.set(source, { sig: blurSig, data: smoothData });
      }
    }
  }

  const filter = getFilterById(config.filterId);
  const fAmt = config.filterId === "original" ? 0 : config.filterStrength / 100;
  const g = filter.grade;

  // Precompute scalar factors outside the pixel loop for blazing speed
  const smoothAmt = config.skinSmooth / 100;
  const brightAmt = config.skinBright / 100;
  const rosyAmt = config.rosyGlow / 100;
  const blemishAmt = config.blemishSoft / 100;
  const denoiseAmt = config.denoise / 100;

  // Combine eye sharpness + clarity + automatic Super-Res crispness boost
  const superResBoost = config.superResScale === 4 ? 0.55 : config.superResScale === 2 ? 0.34 : 0;
  const sharpAmt = (config.eyeSharp / 100) * 0.78 + (config.clarity / 100) * 0.42 + superResBoost;

  const expMul = Math.pow(2, (config.exposure + g.brightness * fAmt) / 48);
  const totalContrast = config.contrast + g.contrast * fAmt;
  const contrastFactor = (100 + totalContrast) / 100;
  const highlightsAmt = config.highlights / 100;
  const shadowsAmt = config.shadows / 100;
  const warmthAmt = config.warmth / 100;
  const totalSat = (config.saturation + g.saturation * fAmt) / 100;
  const vibAmt = config.vibrance / 100;
  const fadeLift = g.fade * fAmt;

  const rGain = 1 + (g.rGain - 1) * fAmt;
  const gGain = 1 + (g.gGain - 1) * fAmt;
  const bGain = 1 + (g.bGain - 1) * fAmt;

  const shR = g.shadowTint[0] * fAmt;
  const shG = g.shadowTint[1] * fAmt;
  const shB = g.shadowTint[2] * fAmt;
  const hiR = g.highlightTint[0] * fAmt;
  const hiG = g.highlightTint[1] * fAmt;
  const hiB = g.highlightTint[2] * fAmt;

  const lipAmt = (config.lipTint || 0) / 100;
  const lipShade = (LIP_TONE_PRESETS.find((t) => t.id === config.lipTone) ?? LIP_TONE_PRESETS[0]).rgb;
  const teethAmt = (config.teethWhiten || 0) / 100;
  const contourAmt = (config.contour || 0) / 100;
  const darkCircleAmt = (config.darkCircleRemove || 0) / 100;
  const wrinkleAmt = (config.wrinkleSmooth || 0) / 100;
  const evenToneAmt = (config.evenSkinTone || 0) / 100;

  const hairAmt =
    config.hairTone && config.hairTone !== "natural" ? (config.hairColorStrength || 0) / 100 : 0;
  const hairShineAmt = (config.hairShine || 0) / 100;
  const hairRgb = (HAIR_TONE_PRESETS.find((h) => h.id === config.hairTone) ?? HAIR_TONE_PRESETS[0]).rgb;
  const neuralHair = hairAmt > 0 || hairShineAmt > 0 ? getAiHairMask(source) : null;

  const facePts = config.reshape?.points;
  const faceCx = (facePts?.faceCenterX ?? 0.5) * w;
  const faceCy = (facePts?.faceCenterY ?? 0.38) * h;
  const eyeLx = (facePts?.eyeLeftX ?? 0.43) * w;
  const eyeRx = (facePts?.eyeRightX ?? 0.57) * w;
  const eyeY = (facePts?.eyeY ?? 0.33) * h;
  const mouthY = (facePts?.mouthY ?? 0.455) * h;
  const eyeDistPx = Math.max(Math.min(w, h) * 0.08, Math.abs(eyeRx - eyeLx));
  const underEyeY = eyeY + eyeDistPx * 0.2;
  const underEyeRx = eyeDistPx * 0.36;
  const underEyeRy = eyeDistPx * 0.16;

  const curveLut = hasActiveToneCurve(config.toneCurve)
    ? buildToneCurveLut(config.toneCurve)
    : null;
  const hslActive = hasActiveHsl(config.hsl);

  const grainStrength = (config.grain / 100) * 26;
  let noiseSeed = 1337;

  const len = data.length;
  for (let i = 0; i < len; i += 4) {
    const pxIdx = i >> 2;
    const py = (pxIdx / w) | 0;
    const px = pxIdx - py * w;

    let r = data[i];
    let gr = data[i + 1];
    let b = data[i + 2];

    const skinMask =
      smoothAmt > 0 ||
      brightAmt > 0 ||
      rosyAmt > 0 ||
      blemishAmt > 0 ||
      contourAmt > 0 ||
      darkCircleAmt > 0 ||
      wrinkleAmt > 0 ||
      evenToneAmt > 0 ||
      hairAmt > 0 ||
      hairShineAmt > 0
        ? computeSkinMask(r, gr, b)
        : 0;

    if (smoothData) {
      const sr = smoothData[i];
      const sg = smoothData[i + 1];
      const sb = smoothData[i + 2];

      const origLuma = 0.299 * r + 0.587 * gr + 0.114 * b;
      const smoothLuma = 0.299 * sr + 0.587 * sg + 0.114 * sb;
      const edgeDiff = Math.abs(origLuma - smoothLuma);

      // Bilateral edge-preserving factor: keeps eyes, brows, lashes, hair sharp!
      const edgePreservation = 1 / (1 + (edgeDiff / 21) * (edgeDiff / 21));

      // 1. Skin Smoothing + Low-Light Denoise
      const blendSmooth =
        Math.min(
          0.92,
          smoothAmt * (0.14 + 0.86 * skinMask) * edgePreservation +
            denoiseAmt * 0.42 * edgePreservation
        );

      if (blendSmooth > 0.001) {
        r = r + (sr - r) * blendSmooth;
        gr = gr + (sg - gr) * blendSmooth;
        b = b + (sb - b) * blendSmooth;
      }

      // 2. Blemish & Under-Eye Softening (gently lifts dark micro-spots on skin)
      if (blemishAmt > 0 && skinMask > 0.15) {
        const darkDelta = smoothLuma - origLuma;
        if (darkDelta > 3 && darkDelta < 45) {
          const lift = Math.min(0.85, blemishAmt * skinMask * 0.85);
          r += (sr - r) * lift;
          gr += (sg - gr) * lift;
          b += (sb - b) * lift;
        }
      }

      // 3. Eye & Detail Micro-Sharpening + Super-Res Clarity
      // Automatically attenuated on smoothed skin so pores stay silky while eyes pop!
      if (sharpAmt > 0.01) {
        const skinAtten = 1 - skinMask * smoothAmt * 0.78;
        const detailMul = sharpAmt * skinAtten;
        r += (data[i] - sr) * detailMul;
        gr += (data[i + 1] - sg) * detailMul;
        b += (data[i + 2] - sb) * detailMul;
      }
    }

    // 4. Skin Brightening (Dewy Luminance Lift) & Rosy Blush
    if (skinMask > 0.02) {
      if (brightAmt > 0) {
        const lift = brightAmt * skinMask * 26;
        const normR = r / 255;
        const normG = gr / 255;
        const normB = b / 255;
        r += lift * (1 - normR * 0.45);
        gr += lift * (1 - normG * 0.45);
        b += lift * (1 - normB * 0.42);
      }
      if (rosyAmt > 0) {
        const blush = rosyAmt * skinMask;
        r += blush * 15;
        gr -= blush * 3;
        b += blush * 3.5;
      }

      // 4a-1. Under-Eye Dark Circle Removal (targets crescent zones beneath both eyes)
      if (darkCircleAmt > 0 && Math.abs(py - underEyeY) < underEyeRy * 1.45) {
        const dLy = (py - underEyeY) / underEyeRy;
        const dLx = (px - eyeLx) / underEyeRx;
        const dRx = (px - eyeRx) / underEyeRx;
        const distL = dLx * dLx + dLy * dLy;
        const distR = dRx * dRx + dLy * dLy;
        const minD = distL < distR ? distL : distR;
        if (minD < 1) {
          const wEye = (1 - minD) * (1 - minD) * darkCircleAmt * skinMask;
          // Brighten shadow & warm out cool/purplish under-eye cast
          r += wEye * 26;
          gr += wEye * 22;
          b += wEye * 15;
          if (smoothData) {
            const blend = Math.min(0.75, wEye * 0.72);
            r += (smoothData[i] - r) * blend;
            gr += (smoothData[i + 1] - gr) * blend;
            b += (smoothData[i + 2] - b) * blend;
          }
        }
      }

      // 4a-2. Fine Wrinkle & Nasolabial Smile-Line Softening
      if (wrinkleAmt > 0 && smoothData) {
        const sr = smoothData[i];
        const sg = smoothData[i + 1];
        const sb = smoothData[i + 2];
        const curL = 0.299 * r + 0.587 * gr + 0.114 * b;
        const smL = 0.299 * sr + 0.587 * sg + 0.114 * sb;
        const creaseDepth = smL - curL;
        if (creaseDepth > 2 && creaseDepth < 38) {
          // Stronger around eye corners & nasolabial zone
          const nearSmile =
            Math.abs(py - mouthY) < eyeDistPx * 0.55 && Math.abs(px - faceCx) < eyeDistPx * 0.95
              ? 1.25
              : 0.85;
          const lift = Math.min(0.86, wrinkleAmt * skinMask * nearSmile * 0.78);
          r += (sr - r) * lift;
          gr += (sg - gr) * lift;
          b += (sb - b) * lift;
        }
      }

      // 4a-3. Even Skin Tone & Local Lighting Balance (softens harsh shadows/hotspots on skin)
      if (evenToneAmt > 0) {
        const curL = 0.299 * r + 0.587 * gr + 0.114 * b;
        const targetL = 176; // radiant balanced skin midpoint
        const diff = targetL - curL;
        const balance = diff * evenToneAmt * skinMask * 0.24;
        r += balance;
        gr += balance * 0.98;
        b += balance * 0.95;
      }
    }

    // 4b. Virtual Lip Tint & Natural Teeth Whitening
    if (lipAmt > 0) {
      const lipMask = computeLipMask(r, gr, b);
      if (lipMask > 0.04) {
        const blend = Math.min(0.62, lipMask * lipAmt * 0.65);
        const lumaFactor = (0.299 * r + 0.587 * gr + 0.114 * b) / 155;
        r = r + (lipShade[0] * lumaFactor - r) * blend;
        gr = gr + (lipShade[1] * lumaFactor - gr) * blend;
        b = b + (lipShade[2] * lumaFactor - b) * blend;
      }
    }
    if (teethAmt > 0) {
      const teethMask = computeTeethMask(r, gr, b);
      if (teethMask > 0.05) {
        const wT = teethMask * teethAmt;
        const gray = 0.299 * r + 0.587 * gr + 0.114 * b;
        r = r + (gray - r) * (0.55 * wT) + 12 * wT;
        gr = gr + (gray - gr) * (0.55 * wT) + 13 * wT;
        b = b + (gray - b) * (0.55 * wT) + 16 * wT;
      }
    }

    // 4c. Subtle 3D Face Contouring (lifts nose bridge/forehead center, softly sculpts cheek perimeter)
    if (contourAmt > 0 && skinMask > 0.08) {
      const ndx = (px - faceCx) / (w * 0.22);
      const ndy = (py - faceCy) / (h * 0.24);
      const radial = Math.sqrt(ndx * ndx + ndy * ndy);
      if (radial < 0.45) {
        // Center T-zone soft highlight
        const hi = (1 - radial / 0.45) * contourAmt * skinMask * 14;
        r += hi;
        gr += hi * 0.98;
        b += hi * 0.94;
      } else if (radial > 0.62 && radial < 1.25) {
        // Cheekbone & jawline subtle bronze sculpt shadow
        const sh = Math.sin(((radial - 0.62) / 0.63) * Math.PI) * contourAmt * skinMask * 18;
        r -= sh * 0.72;
        gr -= sh * 0.95;
        b -= sh * 1.15;
      }
    }

    // 4d. AI Hair Color Dye & Glossy Sheen (MediaPipe Neural Hair Mask + graceful fallback)
    if (hairAmt > 0 || hairShineAmt > 0) {
      let hairProb = 0;
      if (neuralHair) {
        const mx = Math.min(neuralHair.width - 1, ((px / w) * neuralHair.width) | 0);
        const my = Math.min(neuralHair.height - 1, ((py / h) * neuralHair.height) | 0);
        hairProb = neuralHair.probs[my * neuralHair.width + mx];
        if (hairProb < 0.28) {
          hairProb = 0;
        } else {
          hairProb = Math.min(1, (hairProb - 0.28) / 0.45) * (1 - skinMask * 0.85);
        }
      } else {
        // Instant dark/upper-head hair heuristic while neural hair model warms up
        const luma = 0.299 * r + 0.587 * gr + 0.114 * b;
        const ny = py / h;
        const nx = Math.abs(px / w - 0.5);
        if (ny < 0.72 && nx < 0.42 && luma < 115 && skinMask < 0.25) {
          const darkW = Math.max(0, 1 - luma / 115);
          const posW = Math.max(0, 1 - nx / 0.42) * Math.max(0, 1 - Math.max(0, ny - 0.45) / 0.28);
          hairProb = darkW * posW * 0.82;
        }
      }

      if (hairProb > 0.02) {
        const luma = 0.299 * r + 0.587 * gr + 0.114 * b;
        if (hairAmt > 0) {
          // Preserve real strand highlights & shadows while shifting hue cleanly
          const toneScale = 0.42 + (luma / 180) * 0.95;
          const targetR = Math.min(255, hairRgb[0] * toneScale);
          const targetG = Math.min(255, hairRgb[1] * toneScale);
          const targetB = Math.min(255, hairRgb[2] * toneScale);
          const blend = Math.min(0.78, hairProb * hairAmt * 0.76);
          r = r + (targetR - r) * blend;
          gr = gr + (targetG - gr) * blend;
          b = b + (targetB - b) * blend;
        }
        if (hairShineAmt > 0) {
          // Boost specular hair strand highlights for silky salon sheen
          const spec = Math.max(0, (luma - 52) / 140);
          const gloss = spec * spec * hairProb * hairShineAmt * 42;
          r += gloss;
          gr += gloss * 0.98;
          b += gloss * 0.96;
        }
      }
    }

    // 5. Exposure + Highlights/Shadows
    r *= expMul;
    gr *= expMul;
    b *= expMul;

    if (shadowsAmt !== 0 || highlightsAmt !== 0) {
      const luma01 = (0.299 * r + 0.587 * gr + 0.114 * b) / 255;
      if (shadowsAmt !== 0 && luma01 < 0.55) {
        const wSh = (0.55 - luma01) / 0.55;
        const delta = shadowsAmt * wSh * wSh * 46;
        r += delta;
        gr += delta;
        b += delta;
      }
      if (highlightsAmt !== 0 && luma01 > 0.45) {
        const wHi = (luma01 - 0.45) / 0.55;
        const delta = highlightsAmt * wHi * wHi * 46;
        r += delta;
        gr += delta;
        b += delta;
      }
    }

    // 6. Warmth + Filter RGB Gain + Split Tone
    if (warmthAmt !== 0) {
      r += warmthAmt * 22;
      gr += warmthAmt * 5;
      b -= warmthAmt * 22;
    }

    r *= rGain;
    gr *= gGain;
    b *= bGain;

    if (fAmt > 0) {
      const l = clamp255(0.299 * r + 0.587 * gr + 0.114 * b) / 255;
      const shW = 1 - l;
      r += shR * shW + hiR * l;
      gr += shG * shW + hiG * l;
      b += shB * shW + hiB * l;
    }

    // 7. Contrast & Film Black Fade
    r = (r - 128) * contrastFactor + 128 + fadeLift * (1 - clamp255(r) / 255);
    gr = (gr - 128) * contrastFactor + 128 + fadeLift * (1 - clamp255(gr) / 255);
    b = (b - 128) * contrastFactor + 128 + fadeLift * (1 - clamp255(b) / 255);

    // 8. Saturation & Smart Vibrance (protects skin from oversaturating orange)
    if (totalSat !== 0 || vibAmt !== 0) {
      const gray = 0.299 * r + 0.587 * gr + 0.114 * b;
      const maxC = Math.max(r, gr, b);
      const minC = Math.min(r, gr, b);
      const satLevel = maxC > 0 ? (maxC - minC) / maxC : 0;
      const vibBoost = vibAmt * (1 - satLevel) * (1 - skinMask * 0.5);
      const satMul = Math.max(0, 1 + totalSat + vibBoost);
      r = gray + (r - gray) * satMul;
      gr = gray + (gr - gray) * satMul;
      b = gray + (b - gray) * satMul;
    }

    // 8b. 5-Point Tone Curve LUT (zero-overhead tonal shaping)
    if (curveLut) {
      r = curveLut[clamp255(Math.round(r))];
      gr = curveLut[clamp255(Math.round(gr))];
      b = curveLut[clamp255(Math.round(b))];
    }

    // 8c. 8-Band HSL Pro Color Mixer
    if (hslActive) {
      const [hr, hg, hb] = applyHslToRgb(clamp255(r), clamp255(gr), clamp255(b), config.hsl);
      r = hr;
      gr = hg;
      b = hb;
    }

    // 9. Optional Analog Grain
    if (grainStrength > 0.2) {
      noiseSeed = (noiseSeed * 1664525 + 1013904223) >>> 0;
      const n = ((noiseSeed & 255) / 255 - 0.5) * grainStrength;
      r += n;
      gr += n;
      b += n;
    }

    data[i] = clamp255(r);
    data[i + 1] = clamp255(gr);
    data[i + 2] = clamp255(b);
  }

  ctx.putImageData(origImage, 0, 0);

  // Soft Bloom / Halation Glow (iconic BeautyPlus & B52 luminous skin finish)
  const effectiveBloom = config.bloom + (g.bloomBoost ?? 0) * fAmt;
  if (effectiveBloom > 2) {
    const bloomCanvas = document.createElement("canvas");
    bloomCanvas.width = Math.max(2, Math.round(w * 0.35));
    bloomCanvas.height = Math.max(2, Math.round(h * 0.35));
    const bCtx = bloomCanvas.getContext("2d")!;
    bCtx.filter = `blur(${Math.max(4, Math.round(Math.min(w, h) * 0.018))}px) brightness(1.08)`;
    bCtx.drawImage(baseCanvas, 0, 0, bloomCanvas.width, bloomCanvas.height);

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = Math.min(0.45, (effectiveBloom / 100) * 0.36);
    ctx.drawImage(bloomCanvas, 0, 0, w, h);
    ctx.restore();
  }

  // Full AI Makeup Overlay (Eyeshadow, Eyeliner, Lashes, Eyebrows, Contact Lenses, Catchlight)
  applyFullMakeupOverlay(ctx, w, h, config.makeup, config.reshape?.points);

  // Automatic Sky Replacement & Diagonal Sunlight God Rays (respects foreground portrait mask)
  if ((config.skyPreset && config.skyPreset !== "none" && config.skyStrength > 0) || (config.sunbeamIntensity ?? 0) > 0) {
    applySkyAndSunbeams(
      baseCanvas,
      config.skyPreset ?? "none",
      config.skyStrength ?? 0,
      config.sunbeamIntensity ?? 0,
      portraitMask
    );
  }

  // Smart Subject Cutout, Transparent PNG & Pro Cutout Effects
  const isTransparentCutout =
    Boolean(config.cutout?.enabled) && config.cutout.backdropId === "transparent";
  const hasCutoutActive =
    Boolean(config.cutout?.enabled) &&
    (config.cutout.backdropId !== "none" || (config.cutout.effect ?? "none") !== "none");

  if (hasCutoutActive) {
    applySmartCutoutBackdrop(baseCanvas, config.cutout, {
      customBackdropImg: options.customBackdropImg,
      maskSource: source,
      isExport: options.mode === "export",
    });
  }

  // Skip opaque full-canvas post-overlays when exporting transparent PNG so alpha stays 100% pure
  if (!(isTransparentCutout && options.mode === "export")) {
    // Optical Portrait Bokeh Depth Blur
    if (config.portraitBokeh > 0 && !isTransparentCutout) {
      applyPortraitBokeh(baseCanvas, config);
    }

    // Directional Studio Relight Key Light
    if (!isTransparentCutout) {
      applyStudioRelight(ctx, w, h, config);
    }

    // Subtle Vignette
    if (config.vignette > 0 && !isTransparentCutout) {
      ctx.save();
      const grad = ctx.createRadialGradient(
        w / 2,
        h / 2,
        Math.min(w, h) * 0.32,
        w / 2,
        h / 2,
        Math.max(w, h) * 0.72
      );
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.75, (config.vignette / 100) * 0.68)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Atmospheric Overlay Effects
    drawEffectOverlay(ctx, w, h, config);

    // Client-side Artistic Style Engine (Anime Ink, Watercolor, Pencil Sketch, Oil Paint, Pop Art)
    if (config.artStyle && config.artStyle !== "none" && (config.artStyleStrength ?? 0) > 0) {
      applyArtisticStyle(baseCanvas, config.artStyle, config.artStyleStrength ?? 78);
    }
  }

  // Freehand Neon / Glitter / Heart Doodles & Draggable 3D Stickers / Artistic Text
  drawDoodlesAndStickers(ctx, w, h, config.doodles, config.stickers);

  // Frame & Caption (skip solid frame wrapper on transparent PNG export)
  if (isTransparentCutout && options.mode === "export") {
    return baseCanvas;
  }
  const framedCanvas = applyFrameAndCaption(baseCanvas, config);

  // Photography Signature & EXIF Watermark Frame
  if (config.watermark?.enabled) {
    applyWatermarkFrame(framedCanvas, config.watermark);
  }
  return framedCanvas;
}

/**
 * Loads an image URL or DataURL safely into an HTMLImageElement.
 */
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Không thể tải ảnh nguồn."));
    img.src = src;
  });
}

/**
 * Generates a compact JPEG data URL for fast Gemini AI analysis or Setlog thumbnails.
 */
export function canvasToCompactJpeg(
  source: HTMLImageElement | HTMLCanvasElement,
  maxSide = 640,
  quality = 0.82
): string {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  const ratio = Math.min(1, maxSide / Math.max(srcW, srcH));
  const w = Math.max(2, Math.round(srcW * ratio));
  const h = Math.max(2, Math.round(srcH * ratio));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);
  return c.toDataURL("image/jpeg", quality);
}
