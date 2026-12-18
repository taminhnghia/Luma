import type {
  ArtStyleId,
  CropAspectId,
  CropTransformConfig,
  HslBandId,
  HslConfig,
  ToneCurveConfig,
  WatermarkConfig,
} from "../types/studio";

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/* ============================================================================
 * 1. CROP, STRAIGHTEN, FLIP & PERSPECTIVE TRANSFORM
 * ============================================================================ */

const ASPECT_RATIO_MAP: Record<Exclude<CropAspectId, "original">, number> = {
  "1:1": 1,
  "4:5": 4 / 5,
  "3:4": 3 / 4,
  "9:16": 9 / 16,
  "3:2": 3 / 2,
  "16:9": 16 / 9,
};

export function hasActiveCropTransform(crop?: CropTransformConfig): boolean {
  if (!crop) return false;
  return (
    crop.aspect !== "original" ||
    Math.abs(crop.rotateDeg) > 0.05 ||
    crop.flipH ||
    crop.flipV ||
    Math.abs(crop.perspectiveX) > 0.2 ||
    Math.abs(crop.perspectiveY) > 0.2
  );
}

/**
 * Applies rotation (auto-zoomed to avoid black corners), H/V flip,
 * aspect ratio center crop, and subtle horizontal/vertical perspective keystone correction.
 */
export function applyCropAndTransform(
  sourceCanvas: HTMLCanvasElement,
  crop?: CropTransformConfig
): HTMLCanvasElement {
  if (!crop || !hasActiveCropTransform(crop)) return sourceCanvas;

  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;

  // Determine target aspect dimensions while preserving crisp resolution
  let outW = srcW;
  let outH = srcH;
  if (crop.aspect !== "original") {
    const targetRatio = ASPECT_RATIO_MAP[crop.aspect];
    const srcRatio = srcW / Math.max(1, srcH);
    if (srcRatio > targetRatio) {
      outH = srcH;
      outW = Math.max(2, Math.round(srcH * targetRatio));
    } else {
      outW = srcW;
      outH = Math.max(2, Math.round(srcW / targetRatio));
    }
  }

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const rad = (crop.rotateDeg * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));

  // Auto-scale so rotated bounding box covers the cropped viewport with zero black triangles
  const coverScaleX = (outW * absCos + outH * absSin) / Math.max(1, srcW);
  const coverScaleY = (outW * absSin + outH * absCos) / Math.max(1, srcH);
  const baseScale = Math.max(1, coverScaleX, coverScaleY);

  ctx.save();
  ctx.translate(outW * 0.5, outH * 0.5);
  ctx.scale(crop.flipH ? -1 : 1, crop.flipV ? -1 : 1);
  if (Math.abs(rad) > 0.0005) {
    ctx.rotate(rad);
  }
  ctx.scale(baseScale, baseScale);
  ctx.drawImage(sourceCanvas, -srcW * 0.5, -srcH * 0.5, srcW, srcH);
  ctx.restore();

  // Optional perspective keystone tilt (clean scanline trapezoid warp)
  if (Math.abs(crop.perspectiveX) > 0.2 || Math.abs(crop.perspectiveY) > 0.2) {
    const px = crop.perspectiveX / 100; // -0.3..0.3
    const py = crop.perspectiveY / 100; // -0.3..0.3
    const srcData = ctx.getImageData(0, 0, outW, outH);
    const dstData = ctx.createImageData(outW, outH);
    const s = srcData.data;
    const d = dstData.data;
    const zoom = 1 + (Math.abs(px) + Math.abs(py)) * 0.58;

    for (let y = 0; y < outH; y++) {
      const ny = (y / Math.max(1, outH - 1)) * 2 - 1; // -1..1
      for (let x = 0; x < outW; x++) {
        const nx = (x / Math.max(1, outW - 1)) * 2 - 1; // -1..1
        const sxNorm = (nx / (1 + ny * py * 0.65)) / zoom;
        const syNorm = (ny / (1 + nx * px * 0.65)) / zoom;
        const sx = Math.max(0, Math.min(outW - 1, Math.round((sxNorm + 1) * 0.5 * (outW - 1))));
        const sy = Math.max(0, Math.min(outH - 1, Math.round((syNorm + 1) * 0.5 * (outH - 1))));
        const di = (y * outW + x) * 4;
        const si = (sy * outW + sx) * 4;
        d[di] = s[si];
        d[di + 1] = s[si + 1];
        d[di + 2] = s[si + 2];
        d[di + 3] = s[si + 3];
      }
    }
    ctx.putImageData(dstData, 0, 0);
  }

  return outCanvas;
}

/* ============================================================================
 * 2. 5-POINT TONE CURVE LUT (0..255 PRECOMPUTED)
 * ============================================================================ */

export function hasActiveToneCurve(curve?: ToneCurveConfig): boolean {
  if (!curve) return false;
  return (
    curve.blacks !== 0 ||
    curve.shadows !== 0 ||
    curve.midtones !== 0 ||
    curve.highlights !== 0 ||
    curve.whites !== 0
  );
}

/**
 * Generates a smooth 256-entry tonal lookup table from 5 anchor points
 * (Blacks, Shadows, Midtones, Highlights, Whites) using Catmull-Rom interpolation.
 */
export function buildToneCurveLut(curve: ToneCurveConfig): Uint8Array {
  const lut = new Uint8Array(256);
  const ys = [
    clamp01(0 + (curve.blacks / 40) * 0.14),
    clamp01(0.25 + (curve.shadows / 40) * 0.18),
    clamp01(0.5 + (curve.midtones / 40) * 0.2),
    clamp01(0.75 + (curve.highlights / 40) * 0.18),
    clamp01(1 + (curve.whites / 40) * 0.14),
  ];

  // Ensure smooth monotonic-friendly spline over the 4 segments [0,0.25], [0.25,0.5], [0.5,0.75], [0.75,1]
  for (let i = 0; i < 256; i++) {
    const tNorm = i / 255;
    const scaled = tNorm * 4;
    const seg = Math.min(3, Math.floor(scaled));
    const t = scaled - seg;
    const p0 = ys[Math.max(0, seg - 1)];
    const p1 = ys[seg];
    const p2 = ys[seg + 1];
    const p3 = ys[Math.min(4, seg + 2)];

    const t2 = t * t;
    const t3 = t2 * t;
    const val =
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    lut[i] = clamp255(Math.round(clamp01(val) * 255));
  }
  return lut;
}

/* ============================================================================
 * 3. 8-BAND HSL PRO COLOR MIXER
 * ============================================================================ */

const HSL_BAND_KEYS: HslBandId[] = [
  "red",
  "orange",
  "yellow",
  "green",
  "aqua",
  "blue",
  "purple",
  "magenta",
];

const HSL_CENTERS = [0, 32, 60, 120, 180, 228, 276, 324];
const HSL_SPREADS = [30, 26, 36, 48, 44, 42, 42, 34];

export function hasActiveHsl(hsl?: HslConfig): boolean {
  if (!hsl) return false;
  for (const key of HSL_BAND_KEYS) {
    const b = hsl[key];
    if (b && (b.h !== 0 || b.s !== 0 || b.l !== 0)) return true;
  }
  return false;
}

function hueToRgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

/**
 * Fast per-pixel 8-band HSL mixer. Smoothly blends neighboring hue bands
 * so skin tones, skies, foliage, and outfits shift cleanly with zero banding.
 */
export function applyHslToRgb(
  r: number,
  g: number,
  b: number,
  hsl: HslConfig
): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d < 0.015) return [r, g, b];

  const l = (max + min) * 0.5;
  const s = d / (1 - Math.abs(2 * l - 1) + 1e-6);

  let hDeg = 0;
  if (max === rn) {
    hDeg = (((gn - bn) / d) % 6) * 60;
  } else if (max === gn) {
    hDeg = ((bn - rn) / d + 2) * 60;
  } else {
    hDeg = ((rn - gn) / d + 4) * 60;
  }
  if (hDeg < 0) hDeg += 360;

  let dh = 0;
  let ds = 0;
  let dl = 0;
  const satGate = Math.min(1, s * 3.2);

  for (let i = 0; i < 8; i++) {
    const band = hsl[HSL_BAND_KEYS[i]];
    if (!band || (band.h === 0 && band.s === 0 && band.l === 0)) continue;
    let dist = Math.abs(hDeg - HSL_CENTERS[i]);
    if (dist > 180) dist = 360 - dist;
    const spread = HSL_SPREADS[i];
    if (dist >= spread) continue;
    const t = 1 - dist / spread;
    const w = t * t * (3 - 2 * t) * satGate;
    dh += band.h * w;
    ds += band.s * w;
    dl += band.l * w;
  }

  if (Math.abs(dh) < 0.05 && Math.abs(ds) < 0.05 && Math.abs(dl) < 0.05) {
    return [r, g, b];
  }

  const newH = (((hDeg + dh * 0.72) % 360) + 360) % 360 / 360;
  const newS = clamp01(s * (1 + ds * 0.018));
  const newL = clamp01(l + dl * 0.0045 * (1 - Math.abs(l - 0.5) * 1.1));

  if (newS <= 0.001) {
    const gray = clamp255(Math.round(newL * 255));
    return [gray, gray, gray];
  }

  const q = newL < 0.5 ? newL * (1 + newS) : newL + newS - newL * newS;
  const p = 2 * newL - q;
  return [
    clamp255(Math.round(hueToRgb(p, q, newH + 1 / 3) * 255)),
    clamp255(Math.round(hueToRgb(p, q, newH) * 255)),
    clamp255(Math.round(hueToRgb(p, q, newH - 1 / 3) * 255)),
  ];
}

/* ============================================================================
 * 4. CLIENT-SIDE ARTISTIC STYLE ENGINE (100% FREE, INSTANT CANVAS)
 * ============================================================================ */

export function applyArtisticStyle(
  canvas: HTMLCanvasElement,
  style: ArtStyleId,
  strength: number
): void {
  if (!style || style === "none" || strength <= 0) return;
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;

  const alpha = clamp01(strength / 100);
  const origData = ctx.getImageData(0, 0, w, h);
  const orig = origData.data;

  // Pre-build a soft blurred base for painterly / anime flattening / sketch high-pass
  const blurCanvas = document.createElement("canvas");
  blurCanvas.width = w;
  blurCanvas.height = h;
  const bCtx = blurCanvas.getContext("2d", { willReadFrequently: true })!;
  const radius =
    style === "watercolor"
      ? Math.max(2.5, Math.min(w, h) * 0.007)
      : style === "oil_paint"
        ? Math.max(2, Math.min(w, h) * 0.0055)
        : style === "pencil_sketch"
          ? Math.max(2.2, Math.min(w, h) * 0.006)
          : Math.max(1.5, Math.min(w, h) * 0.0038);
  bCtx.filter = `blur(${radius.toFixed(1)}px)`;
  bCtx.drawImage(canvas, 0, 0);
  bCtx.filter = "none";
  const blur = bCtx.getImageData(0, 0, w, h).data;

  const outData = ctx.createImageData(w, h);
  const out = outData.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = orig[i];
      const g = orig[i + 1];
      const b = orig[i + 2];
      const br = blur[i];
      const bg = blur[i + 1];
      const bb = blur[i + 2];

      // Fast local edge magnitude via right/bottom pixel delta
      const ix = x + 1 < w ? i + 4 : i;
      const iy = y + 1 < h ? i + w * 4 : i;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const lumX = 0.299 * orig[ix] + 0.587 * orig[ix + 1] + 0.114 * orig[ix + 2];
      const lumY = 0.299 * orig[iy] + 0.587 * orig[iy + 1] + 0.114 * orig[iy + 2];
      const edge = Math.abs(lum - lumX) + Math.abs(lum - lumY);

      let sr = r;
      let sg = g;
      let sb = b;

      if (style === "anime_ink") {
        // Cel-shaded quantized pastel colors + crisp dark ink contours
        const levels = 7;
        const qr = Math.round((br / 255) * levels) * (255 / levels);
        const qg = Math.round((bg / 255) * levels) * (255 / levels);
        const qb = Math.round((bb / 255) * levels) * (255 / levels);
        // Vibrant cel boost
        const qLum = 0.299 * qr + 0.587 * qg + 0.114 * qb;
        sr = clamp255(qLum + (qr - qLum) * 1.28 + 8);
        sg = clamp255(qLum + (qg - qLum) * 1.25 + 6);
        sb = clamp255(qLum + (qb - qLum) * 1.28 + 10);
        if (edge > 22) {
          const ink = Math.min(0.86, (edge - 22) / 48);
          sr = sr * (1 - ink) + 26 * ink;
          sg = sg * (1 - ink) + 22 * ink;
          sb = sb * (1 - ink) + 34 * ink;
        }
      } else if (style === "watercolor") {
        // Soft pigment pooling + subtle warm paper texture + gentle pigment rim
        const paper = (((x * 13 + y * 29) & 15) - 7.5) * 1.1;
        const bLum = 0.299 * br + 0.587 * bg + 0.114 * bb;
        const satBoost = 1.22;
        sr = clamp255(bLum + (br - bLum) * satBoost + 12 + paper);
        sg = clamp255(bLum + (bg - bLum) * satBoost + 9 + paper * 0.9);
        sb = clamp255(bLum + (bb - bLum) * satBoost + 6 + paper * 0.8);
        if (edge > 16) {
          const rim = Math.min(0.28, (edge - 16) / 90);
          sr *= 1 - rim * 0.55;
          sg *= 1 - rim * 0.65;
          sb *= 1 - rim * 0.45;
        }
      } else if (style === "pencil_sketch") {
        // Classic color-dodge pencil sketch: lum / (255 - invBlur)
        const bLum = 0.299 * br + 0.587 * bg + 0.114 * bb;
        const invBlur = 255 - bLum;
        const dodge = invBlur >= 253 ? 255 : Math.min(255, (lum * 255) / (255 - invBlur + 1));
        const hatch = ((x + y) % 5 === 0 && lum < 130 ? -18 : 0) + ((x - y + 4000) % 7 === 0 && lum < 85 ? -16 : 0);
        const edgeDark = edge > 14 ? Math.min(75, (edge - 14) * 1.4) : 0;
        const sketch = clamp255(dodge * 0.94 - edgeDark + hatch);
        // Subtle warm graphite paper tint
        sr = clamp255(sketch * 0.99 + 4);
        sg = clamp255(sketch * 0.98 + 2);
        sb = clamp255(sketch * 0.95);
      } else if (style === "oil_paint") {
        // Rich impasto quantized brush texture with warm highlights
        const steps = 10;
        const strokeMod = Math.sin(x * 0.22 + y * 0.11) * 8;
        const or = Math.round((clamp255(br + strokeMod) / 255) * steps) * (255 / steps);
        const og = Math.round((clamp255(bg + strokeMod * 0.8) / 255) * steps) * (255 / steps);
        const ob = Math.round((clamp255(bb + strokeMod * 0.6) / 255) * steps) * (255 / steps);
        const oLum = 0.299 * or + 0.587 * og + 0.114 * ob;
        sr = clamp255(oLum + (or - oLum) * 1.32 + 4);
        sg = clamp255(oLum + (og - oLum) * 1.28 + 2);
        sb = clamp255(oLum + (ob - oLum) * 1.22 - 4);
      } else if (style === "pop_art") {
        // Bold comic pop contrast + vibrant cyan/magenta/gold halftone feel
        const dot = ((x % 4 < 2 && y % 4 < 2) ? 10 : -8);
        const cLum = lum + dot;
        if (cLum < 72) {
          sr = 36;
          sg = 22;
          sb = 68;
        } else if (cLum < 138) {
          sr = clamp255(r * 1.32 + 24);
          sg = clamp255(g * 0.72 + 12);
          sb = clamp255(b * 1.24 + 28);
        } else if (cLum < 200) {
          sr = clamp255(r * 1.26 + 26);
          sg = clamp255(g * 1.12 + 10);
          sb = clamp255(b * 0.85);
        } else {
          sr = 254;
          sg = 244;
          sb = 212;
        }
        if (edge > 20) {
          sr *= 0.22;
          sg *= 0.22;
          sb *= 0.28;
        }
      }

      out[i] = clamp255(Math.round(r + (sr - r) * alpha));
      out[i + 1] = clamp255(Math.round(g + (sg - g) * alpha));
      out[i + 2] = clamp255(Math.round(b + (sb - b) * alpha));
      out[i + 3] = orig[i + 3];
    }
  }

  ctx.putImageData(outData, 0, 0);
}

/* ============================================================================
 * 5. PHOTOGRAPHY SIGNATURE & EXIF WATERMARK FRAME
 * ============================================================================ */

export function applyWatermarkFrame(
  canvas: HTMLCanvasElement,
  watermark?: WatermarkConfig
): void {
  if (!watermark || !watermark.enabled) return;
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const alpha = clamp01((watermark.opacity || 85) / 100);
  const author = (watermark.authorName || "LumaSnap Studio").trim().slice(0, 48);
  const spec = (watermark.cameraSpec || "50mm · f/1.8 · ISO 100").trim().slice(0, 64);
  const loc = (watermark.locationText || "").trim().slice(0, 48);
  const baseUnit = Math.max(12, Math.min(w, h) * 0.022);

  ctx.save();

  if (watermark.style === "exif_bar") {
    // Expand gallery white EXIF footer cleanly inside the bottom strip
    const barH = Math.max(44, Math.round(h * 0.105));
    const padX = Math.max(16, Math.round(w * 0.04));

    ctx.fillStyle = `rgba(250, 249, 246, ${(0.94 * alpha).toFixed(3)})`;
    ctx.fillRect(0, h - barH, w, barH);

    // Subtle hairline top separator
    ctx.fillStyle = `rgba(24, 24, 27, ${(0.12 * alpha).toFixed(3)})`;
    ctx.fillRect(0, h - barH, w, Math.max(1, Math.round(h * 0.0015)));

    // Left: Author / Studio Name + Location
    ctx.fillStyle = `rgba(18, 18, 22, ${alpha.toFixed(3)})`;
    ctx.font = `700 ${Math.round(baseUnit * 1.05)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const leftY = loc ? h - barH * 0.62 : h - barH * 0.5;
    ctx.fillText(author, padX, leftY);

    if (loc) {
      ctx.fillStyle = `rgba(113, 113, 122, ${alpha.toFixed(3)})`;
      ctx.font = `500 ${Math.round(baseUnit * 0.68)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(loc, padX, h - barH * 0.3);
    }

    // Right: Aperture Emblem + Camera EXIF Spec
    ctx.textAlign = "right";
    ctx.fillStyle = `rgba(244, 63, 94, ${alpha.toFixed(3)})`;
    const dotR = Math.max(3.5, baseUnit * 0.28);
    const specFontSize = Math.round(baseUnit * 0.72);
    ctx.font = `600 ${specFontSize}px ui-monospace, SFMono-Regular, monospace`;
    const specWidth = ctx.measureText(spec).width;
    ctx.beginPath();
    ctx.arc(w - padX - specWidth - dotR * 2.4, h - barH * 0.5, dotR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(39, 39, 42, ${alpha.toFixed(3)})`;
    ctx.fillText(spec, w - padX, h - barH * 0.5);
  } else if (watermark.style === "minimal_sig") {
    const padX = Math.max(16, Math.round(w * 0.04));
    const padY = Math.max(14, Math.round(h * 0.036));
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = Math.max(4, baseUnit * 0.4);
    ctx.shadowOffsetY = 1;
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
    ctx.font = `italic 600 ${Math.round(baseUnit * 1.2)}px Georgia, "Times New Roman", serif`;
    ctx.fillText(`— ${author}`, w - padX, h - padY - (spec ? baseUnit * 0.85 : 0));

    if (spec) {
      ctx.fillStyle = `rgba(244, 244, 245, ${(alpha * 0.82).toFixed(3)})`;
      ctx.font = `500 ${Math.round(baseUnit * 0.62)}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(spec, w - padX, h - padY);
    }
  } else if (watermark.style === "corner_stamp") {
    const pad = Math.max(14, Math.round(w * 0.034));
    const boxW = Math.min(w * 0.62, Math.max(140, baseUnit * 12.5));
    const boxH = Math.max(36, baseUnit * 2.55);
    const x = pad;
    const y = h - pad - boxH;

    ctx.fillStyle = `rgba(9, 9, 13, ${(0.68 * alpha).toFixed(3)})`;
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.22 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, w * 0.0015);
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, Math.max(6, baseUnit * 0.42));
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
    ctx.font = `700 ${Math.round(baseUnit * 0.82)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(`© ${author}`, x + baseUnit * 0.75, y + boxH * 0.36);

    ctx.fillStyle = `rgba(244, 114, 182, ${alpha.toFixed(3)})`;
    ctx.font = `500 ${Math.round(baseUnit * 0.6)}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillText(spec || loc, x + baseUnit * 0.75, y + boxH * 0.72);
  } else if (watermark.style === "diagonal_protect") {
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(-Math.PI / 6);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.22 * alpha).toFixed(3)})`;
    ctx.font = `700 ${Math.round(baseUnit * 1.15)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const stepX = Math.max(160, baseUnit * 12);
    const stepY = Math.max(110, baseUnit * 7.5);
    const diag = Math.hypot(w, h);
    for (let gy = -diag * 0.6; gy <= diag * 0.6; gy += stepY) {
      for (let gx = -diag * 0.6; gx <= diag * 0.6; gx += stepX) {
        ctx.fillText(`© ${author}`, gx, gy);
      }
    }
  }

  ctx.restore();
}

/* ============================================================================
 * 6. REAL-TIME RGB + LUMA HISTOGRAM COMPUTATION (48 BINS)
 * ============================================================================ */

export interface HistogramData {
  r: number[];
  g: number[];
  b: number[];
  luma: number[];
}

export function computeRgbHistogram(canvas: HTMLCanvasElement, bins = 48): HistogramData {
  const rBins = new Float32Array(bins);
  const gBins = new Float32Array(bins);
  const bBins = new Float32Array(bins);
  const lBins = new Float32Array(bins);

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || canvas.width < 2 || canvas.height < 2) {
    return {
      r: Array(bins).fill(0),
      g: Array(bins).fill(0),
      b: Array(bins).fill(0),
      luma: Array(bins).fill(0),
    };
  }

  // Sample cleanly down to ~140px max for <1ms live histogram updates
  const maxS = 140;
  const scale = Math.min(1, maxS / Math.max(canvas.width, canvas.height));
  const sw = Math.max(16, Math.round(canvas.width * scale));
  const sh = Math.max(16, Math.round(canvas.height * scale));
  const tmp = document.createElement("canvas");
  tmp.width = sw;
  tmp.height = sh;
  const tCtx = tmp.getContext("2d", { willReadFrequently: true })!;
  tCtx.drawImage(canvas, 0, 0, sw, sh);
  const data = tCtx.getImageData(0, 0, sw, sh).data;

  const scaleIdx = (bins - 1) / 255;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 20) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    rBins[Math.round(r * scaleIdx)]++;
    gBins[Math.round(g * scaleIdx)]++;
    bBins[Math.round(b * scaleIdx)]++;
    lBins[Math.round(y * scaleIdx)]++;
  }

  let peak = 1;
  for (let i = 0; i < bins; i++) {
    peak = Math.max(peak, rBins[i], gBins[i], bBins[i], lBins[i]);
  }

  const norm = (arr: Float32Array) =>
    Array.from(arr, (v) => Math.min(1, Math.pow(v / peak, 0.72)));

  return {
    r: norm(rBins),
    g: norm(gBins),
    b: norm(bBins),
    luma: norm(lBins),
  };
}
