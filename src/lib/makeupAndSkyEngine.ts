import type {
  BeautyConfig,
  DoodleStroke,
  MakeupConfig,
  ReshapePoints,
  SkyPresetId,
  StickerItem,
} from "../types/studio";
import { EYE_LENS_PRESETS, EYESHADOW_PRESETS } from "./filters";
import type { SubjectMaskRef } from "./reshapeEngine";

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Renders Full AI Makeup anchored to facial eye/brow landmark points:
 * - Blended gradient Eyeshadow + subtle lid shimmer
 * - Winged Eyeliner & delicate fanned Lashes
 * - Natural arched Eyebrows
 * - Colored Contact Lenses + sparkling Studio Catchlight dots
 */
export function applyFullMakeupOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  makeup: MakeupConfig | undefined,
  points: ReshapePoints | undefined
): void {
  if (!makeup || !points) return;
  const hasAny =
    makeup.eyeshadow > 0 ||
    makeup.eyeliner > 0 ||
    makeup.lashes > 0 ||
    makeup.eyebrow > 0 ||
    (makeup.eyeLens !== "none" && makeup.lensOpacity > 0) ||
    makeup.catchlight > 0;
  if (!hasAny) return;

  const eyeLx = points.eyeLeftX * w;
  const eyeRx = points.eyeRightX * w;
  const eyeY = points.eyeY * h;
  const eyeDist = Math.max(Math.min(w, h) * 0.08, Math.abs(eyeRx - eyeLx));
  const eyeW = eyeDist * 0.34;
  const eyeH = eyeDist * 0.145;

  const eyes = [
    { cx: eyeLx, cy: eyeY, dir: -1 }, // left eye (outer wing goes left)
    { cx: eyeRx, cy: eyeY, dir: 1 },  // right eye (outer wing goes right)
  ];

  ctx.save();

  // 1. Blended Eyeshadow + Lid Shimmer
  if (makeup.eyeshadow > 0 && makeup.eyeshadowTone !== "none") {
    const shade = EYESHADOW_PRESETS.find((s) => s.id === makeup.eyeshadowTone) ?? EYESHADOW_PRESETS[1];
    const alpha = (makeup.eyeshadow / 100) * 0.42;

    for (const eye of eyes) {
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      const grad = ctx.createRadialGradient(
        eye.cx + eye.dir * eyeW * 0.18,
        eye.cy - eyeH * 0.72,
        eyeW * 0.08,
        eye.cx + eye.dir * eyeW * 0.12,
        eye.cy - eyeH * 0.55,
        eyeW * 0.95
      );
      grad.addColorStop(0, shade.hex);
      grad.addColorStop(0.55, shade.hex);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(eye.cx + eye.dir * eyeW * 0.1, eye.cy - eyeH * 0.65, eyeW * 0.85, eyeH * 1.1, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle center-lid pearl shimmer
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = alpha * 0.48;
      const shim = ctx.createRadialGradient(
        eye.cx,
        eye.cy - eyeH * 0.55,
        0,
        eye.cx,
        eye.cy - eyeH * 0.55,
        eyeW * 0.46
      );
      shim.addColorStop(0, shade.shimmerHex);
      shim.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = shim;
      ctx.beginPath();
      ctx.arc(eye.cx, eye.cy - eyeH * 0.55, eyeW * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 2. Colored Contact Lenses (Iris Tint + Outer Limbal Ring)
  if (makeup.eyeLens !== "none" && makeup.lensOpacity > 0) {
    const lens = EYE_LENS_PRESETS.find((l) => l.id === makeup.eyeLens);
    if (lens) {
      const irisR = Math.max(3, eyeDist * 0.095);
      const opacity = (makeup.lensOpacity / 100) * 0.56;
      for (const eye of eyes) {
        ctx.save();
        // Clip strictly to the almond eye opening so lens never bleeds onto eyelids
        ctx.beginPath();
        ctx.ellipse(eye.cx, eye.cy, eyeW * 0.62, eyeH * 0.82, 0, 0, Math.PI * 2);
        ctx.clip();

        ctx.globalCompositeOperation = "color";
        ctx.globalAlpha = opacity;
        const irisGrad = ctx.createRadialGradient(
          eye.cx,
          eye.cy,
          irisR * 0.34,
          eye.cx,
          eye.cy,
          irisR
        );
        irisGrad.addColorStop(0, "rgba(0,0,0,0)");
        irisGrad.addColorStop(0.38, lens.hex);
        irisGrad.addColorStop(0.84, lens.hex);
        irisGrad.addColorStop(1, lens.ringHex);
        ctx.fillStyle = irisGrad;
        ctx.beginPath();
        ctx.arc(eye.cx, eye.cy, irisR, 0, Math.PI * 2);
        ctx.fill();

        // Subtle luminous inner iris glow
        ctx.globalCompositeOperation = "screen";
        ctx.globalAlpha = opacity * 0.36;
        const glowGrad = ctx.createRadialGradient(
          eye.cx,
          eye.cy + irisR * 0.2,
          irisR * 0.25,
          eye.cx,
          eye.cy,
          irisR * 0.92
        );
        glowGrad.addColorStop(0, lens.hex);
        glowGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(eye.cx, eye.cy, irisR * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // 3. Winged Eyeliner
  if (makeup.eyeliner > 0) {
    const a = (makeup.eyeliner / 100) * 0.78;
    const lw = Math.max(1.2, eyeDist * 0.024 * (0.65 + (makeup.eyeliner / 100) * 0.7));
    for (const eye of eyes) {
      ctx.save();
      ctx.strokeStyle = `rgba(22, 16, 20, ${a.toFixed(3)})`;
      ctx.lineWidth = lw;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.filter = `blur(${Math.max(0.4, lw * 0.22).toFixed(1)}px)`;

      const innerX = eye.cx - eye.dir * eyeW * 0.52;
      const midX = eye.cx + eye.dir * eyeW * 0.05;
      const outerX = eye.cx + eye.dir * eyeW * 0.62;
      const wingX = eye.cx + eye.dir * eyeW * 0.84;

      ctx.beginPath();
      ctx.moveTo(innerX, eye.cy - eyeH * 0.08);
      ctx.quadraticCurveTo(midX, eye.cy - eyeH * 0.72, outerX, eye.cy - eyeH * 0.16);
      ctx.quadraticCurveTo(
        outerX + eye.dir * eyeW * 0.12,
        eye.cy - eyeH * 0.25,
        wingX,
        eye.cy - eyeH * 0.48
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Delicate Fanned Lashes
  if (makeup.lashes > 0) {
    const a = (makeup.lashes / 100) * 0.62;
    const lashLen = eyeH * (0.48 + (makeup.lashes / 100) * 0.42);
    for (const eye of eyes) {
      ctx.save();
      ctx.strokeStyle = `rgba(18, 14, 18, ${a.toFixed(3)})`;
      ctx.lineWidth = Math.max(0.9, eyeDist * 0.011);
      ctx.lineCap = "round";
      const count = 9;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1); // 0 inner -> 1 outer
        const bx = eye.cx - eye.dir * eyeW * 0.42 + eye.dir * eyeW * 1.02 * t;
        const arch = Math.sin(t * Math.PI);
        const by = eye.cy - eyeH * (0.14 + arch * 0.48);
        const angle = -Math.PI / 2 + eye.dir * (0.12 + t * 0.55);
        const len = lashLen * (0.55 + t * 0.55);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(
          bx + Math.cos(angle) * len * 0.6,
          by + Math.sin(angle) * len * 0.55,
          bx + Math.cos(angle) * len,
          by + Math.sin(angle) * len
        );
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 5. Natural Sculpted Eyebrows
  if (makeup.eyebrow > 0) {
    const a = (makeup.eyebrow / 100) * 0.44;
    const browY = eyeY - eyeDist * 0.27;
    const bw = Math.max(2, eyeDist * 0.055);
    for (const eye of eyes) {
      ctx.save();
      ctx.strokeStyle = `rgba(52, 38, 32, ${a.toFixed(3)})`;
      ctx.lineWidth = bw;
      ctx.lineCap = "round";
      ctx.filter = `blur(${Math.max(1, bw * 0.32).toFixed(1)}px)`;

      const xStart = eye.cx - eye.dir * eyeW * 0.62;
      const xPeak = eye.cx + eye.dir * eyeW * 0.2;
      const xTail = eye.cx + eye.dir * eyeW * 0.86;
      ctx.beginPath();
      ctx.moveTo(xStart, browY + eyeH * 0.14);
      ctx.quadraticCurveTo(xPeak, browY - eyeH * 0.46, xTail, browY + eyeH * 0.24);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 6. Studio Eye Catchlight Sparkles
  if (makeup.catchlight > 0) {
    const a = (makeup.catchlight / 100) * 0.92;
    const dotR = Math.max(1.3, eyeDist * 0.025);
    for (const eye of eyes) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      // Main upper-left studio softbox sparkle
      ctx.fillStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(eye.cx - dotR * 1.1, eye.cy - dotR * 0.95, dotR, 0, Math.PI * 2);
      ctx.fill();
      // Secondary tiny opposing glint
      ctx.fillStyle = `rgba(255, 250, 240, ${(a * 0.58).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(eye.cx + dotR * 1.15, eye.cy + dotR * 0.85, dotR * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Automatic Sky Replacement & Diagonal Sunlight God-Rays (Sunbeams).
 * Protects foreground portrait subjects using MediaPipe neural mask so hair/faces stay clean!
 */
export function applySkyAndSunbeams(
  canvas: HTMLCanvasElement,
  skyPreset: SkyPresetId,
  skyStrength: number,
  sunbeamIntensity: number,
  subjectMask?: SubjectMaskRef | null
): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;

  // 1. Sky Replacement in upper bright/sky pixels outside foreground subject
  if (skyPreset !== "none" && skyStrength > 0) {
    const skyCanvas = document.createElement("canvas");
    skyCanvas.width = w;
    skyCanvas.height = h;
    const sCtx = skyCanvas.getContext("2d")!;

    const grad = sCtx.createLinearGradient(0, 0, 0, h * 0.72);
    if (skyPreset === "golden_sunset") {
      grad.addColorStop(0, "#1e1b4b");
      grad.addColorStop(0.32, "#be185d");
      grad.addColorStop(0.68, "#fb923c");
      grad.addColorStop(1, "#fde68a");
    } else if (skyPreset === "pink_clouds") {
      grad.addColorStop(0, "#60a5fa");
      grad.addColorStop(0.45, "#f9a8d4");
      grad.addColorStop(0.85, "#fde68a");
      grad.addColorStop(1, "#fff7ed");
    } else if (skyPreset === "clear_azure") {
      grad.addColorStop(0, "#0284c7");
      grad.addColorStop(0.5, "#38bdf8");
      grad.addColorStop(1, "#e0f2fe");
    } else if (skyPreset === "starry_night") {
      grad.addColorStop(0, "#050714");
      grad.addColorStop(0.52, "#172554");
      grad.addColorStop(1, "#312e81");
    } else {
      // aurora_mist
      grad.addColorStop(0, "#090d1f");
      grad.addColorStop(0.42, "#065f46");
      grad.addColorStop(0.76, "#4f46e5");
      grad.addColorStop(1, "#1e1b4b");
    }
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, w, h);

    // Painterly clouds, stars, or aurora ribbons
    if (skyPreset === "golden_sunset" || skyPreset === "pink_clouds" || skyPreset === "clear_azure") {
      const cloudColor =
        skyPreset === "golden_sunset"
          ? "rgba(255, 220, 175, 0.34)"
          : skyPreset === "pink_clouds"
          ? "rgba(255, 240, 248, 0.48)"
          : "rgba(255, 255, 255, 0.45)";
      const clouds = [
        { x: 0.18, y: 0.16, rx: 0.24, ry: 0.065 },
        { x: 0.56, y: 0.12, rx: 0.3, ry: 0.075 },
        { x: 0.82, y: 0.24, rx: 0.22, ry: 0.06 },
        { x: 0.34, y: 0.28, rx: 0.26, ry: 0.055 },
      ];
      for (const c of clouds) {
        const cg = sCtx.createRadialGradient(
          c.x * w,
          c.y * h,
          0,
          c.x * w,
          c.y * h,
          c.rx * w
        );
        cg.addColorStop(0, cloudColor);
        cg.addColorStop(1, "rgba(255,255,255,0)");
        sCtx.save();
        sCtx.translate(c.x * w, c.y * h);
        sCtx.scale(1, (c.ry * h) / Math.max(1, c.rx * w));
        sCtx.translate(-c.x * w, -c.y * h);
        sCtx.fillStyle = cg;
        sCtx.beginPath();
        sCtx.arc(c.x * w, c.y * h, c.rx * w, 0, Math.PI * 2);
        sCtx.fill();
        sCtx.restore();
      }
    } else if (skyPreset === "starry_night") {
      let seed = 9137;
      for (let i = 0; i < 95; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const sx = ((seed & 1023) / 1023) * w;
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const sy = ((seed & 1023) / 1023) * h * 0.58;
        const sr = 0.8 + ((seed >>> 12) % 3) * 0.65;
        sCtx.fillStyle = `rgba(255,255,255,${(0.45 + ((i % 5) * 0.12)).toFixed(2)})`;
        sCtx.beginPath();
        sCtx.arc(sx, sy, sr, 0, Math.PI * 2);
        sCtx.fill();
      }
    } else if (skyPreset === "aurora_mist") {
      sCtx.save();
      sCtx.globalCompositeOperation = "screen";
      const au = sCtx.createLinearGradient(0, h * 0.05, w, h * 0.42);
      au.addColorStop(0, "rgba(52, 211, 153, 0.52)");
      au.addColorStop(0.5, "rgba(56, 189, 248, 0.42)");
      au.addColorStop(1, "rgba(167, 139, 250, 0.45)");
      sCtx.filter = `blur(${Math.max(10, Math.round(w * 0.035))}px)`;
      sCtx.fillStyle = au;
      sCtx.beginPath();
      sCtx.moveTo(0, h * 0.25);
      sCtx.bezierCurveTo(w * 0.3, h * 0.05, w * 0.65, h * 0.38, w, h * 0.14);
      sCtx.lineTo(w, h * 0.38);
      sCtx.bezierCurveTo(w * 0.6, h * 0.5, w * 0.3, h * 0.22, 0, h * 0.42);
      sCtx.closePath();
      sCtx.fill();
      sCtx.restore();
    }

    const imgData = ctx.getImageData(0, 0, w, h);
    const skyData = sCtx.getImageData(0, 0, w, h).data;
    const data = imgData.data;
    const strength = (skyStrength / 100) * 0.88;

    const mW = subjectMask?.width ?? 0;
    const mH = subjectMask?.height ?? 0;
    const mProbs = subjectMask?.probs ?? null;

    const horizonY = h * 0.64;
    for (let y = 0; y < horizonY; y++) {
      const yFade = y < h * 0.38 ? 1 : Math.max(0, 1 - (y - h * 0.38) / (h * 0.26));
      const mRow = mProbs ? Math.min(mH - 1, ((y / h) * mH) | 0) * mW : 0;

      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        // Protect foreground subject strictly if neural mask is available
        let bgWeight = 1;
        if (mProbs) {
          const mx = Math.min(mW - 1, ((x / w) * mW) | 0);
          const fgProb = mProbs[mRow + mx];
          if (fgProb > 0.62) continue;
          bgWeight = fgProb < 0.18 ? 1 : (0.62 - fgProb) / 0.44;
        }

        // Sky pixel probability: high brightness OR sky-like cool/neutral upper background
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const blueBias = (b - r * 0.72) / 140;
        const brightBias = (luma - 108) / 115;
        const skyLikelihood = Math.max(0, Math.min(1, Math.max(brightBias, blueBias * 0.85 + brightBias * 0.55)));
        if (skyLikelihood <= 0.02) continue;

        const blend = Math.min(0.92, skyLikelihood * yFade * bgWeight * strength);
        data[idx] = clamp255(r + (skyData[idx] - r) * blend);
        data[idx + 1] = clamp255(g + (skyData[idx + 1] - g) * blend);
        data[idx + 2] = clamp255(b + (skyData[idx + 2] - b) * blend);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // 2. Volumetric Diagonal Sunbeams (God Rays)
  if (sunbeamIntensity > 0) {
    const alpha = (sunbeamIntensity / 100) * 0.42;
    ctx.save();
    ctx.globalCompositeOperation = "screen";

    const originX = w * 0.86;
    const originY = -h * 0.06;

    // Warm sun corona
    const sunGlow = ctx.createRadialGradient(originX, h * 0.08, 0, originX, h * 0.12, Math.max(w, h) * 0.75);
    sunGlow.addColorStop(0, `rgba(255, 238, 195, ${(alpha * 1.15).toFixed(3)})`);
    sunGlow.addColorStop(0.38, `rgba(255, 195, 128, ${(alpha * 0.48).toFixed(3)})`);
    sunGlow.addColorStop(1, "rgba(255, 180, 120, 0)");
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, w, h);

    // Sculpted diagonal sun shafts
    const shafts = [
      { angle: 2.02, spread: 0.11, len: 1.35, op: 0.55 },
      { angle: 2.24, spread: 0.14, len: 1.45, op: 0.65 },
      { angle: 2.48, spread: 0.1, len: 1.25, op: 0.48 },
      { angle: 2.72, spread: 0.09, len: 1.15, op: 0.36 },
    ];
    const maxLen = Math.hypot(w, h);
    for (const sh of shafts) {
      const a1 = sh.angle - sh.spread / 2;
      const a2 = sh.angle + sh.spread / 2;
      const rLen = maxLen * sh.len;
      const g = ctx.createLinearGradient(
        originX,
        originY,
        originX + Math.cos(sh.angle) * rLen,
        originY + Math.sin(sh.angle) * rLen
      );
      g.addColorStop(0, `rgba(255, 244, 214, ${(alpha * sh.op).toFixed(3)})`);
      g.addColorStop(0.6, `rgba(255, 214, 150, ${(alpha * sh.op * 0.32).toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 210, 140, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(originX + Math.cos(a1) * rLen, originY + Math.sin(a1) * rLen);
      ctx.lineTo(originX + Math.cos(a2) * rLen, originY + Math.sin(a2) * rLen);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Draws freehand Neon / Glitter / Heart / Marker Doodles and draggable 3D Stickers / Artistic Text
 * onto both the live preview canvas and full-resolution HD/4K export.
 */
export function drawDoodlesAndStickers(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  doodles: DoodleStroke[] | undefined,
  stickers: StickerItem[] | undefined
): void {
  const minSide = Math.min(w, h);

  // 1. Freehand Doodles
  if (doodles && doodles.length > 0) {
    for (const stroke of doodles) {
      if (!stroke.points || stroke.points.length < 2) continue;
      const baseWidth = Math.max(2, (stroke.size / 100) * minSide * 0.26);

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (stroke.brush === "neon") {
        // Outer luminous neon halo + crisp white inner core
        ctx.shadowColor = stroke.color;
        ctx.shadowBlur = baseWidth * 2.2;
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = baseWidth * 1.45;
        ctx.beginPath();
        stroke.points.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * w, pt.y * h);
          else ctx.lineTo(pt.x * w, pt.y * h);
        });
        ctx.stroke();

        ctx.shadowBlur = baseWidth * 0.6;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(1.2, baseWidth * 0.52);
        ctx.stroke();
      } else if (stroke.brush === "marker") {
        ctx.strokeStyle = stroke.color;
        ctx.globalAlpha = 0.88;
        ctx.lineWidth = baseWidth * 1.35;
        ctx.beginPath();
        stroke.points.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * w, pt.y * h);
          else ctx.lineTo(pt.x * w, pt.y * h);
        });
        ctx.stroke();
      } else if (stroke.brush === "glitter") {
        // Shimmering star trail along points
        const step = Math.max(1, Math.floor(stroke.points.length / 42));
        for (let i = 0; i < stroke.points.length; i += step) {
          const pt = stroke.points[i];
          const px = pt.x * w;
          const py = pt.y * h;
          const r = baseWidth * (0.9 + ((i * 7) % 5) * 0.22);
          ctx.shadowColor = stroke.color;
          ctx.shadowBlur = r * 1.6;
          ctx.fillStyle = i % 2 === 0 ? "#ffffff" : stroke.color;
          ctx.beginPath();
          ctx.moveTo(px, py - r);
          ctx.lineTo(px + r * 0.28, py - r * 0.28);
          ctx.lineTo(px + r, py);
          ctx.lineTo(px + r * 0.28, py + r * 0.28);
          ctx.lineTo(px, py + r);
          ctx.lineTo(px - r * 0.28, py + r * 0.28);
          ctx.lineTo(px - r, py);
          ctx.lineTo(px - r * 0.28, py - r * 0.28);
          ctx.closePath();
          ctx.fill();
        }
      } else if (stroke.brush === "heart") {
        // Floating heart bead trail
        let lastX = -9999;
        let lastY = -9999;
        const minGap = baseWidth * 2.6;
        for (const pt of stroke.points) {
          const px = pt.x * w;
          const py = pt.y * h;
          if (Math.hypot(px - lastX, py - lastY) < minGap) continue;
          lastX = px;
          lastY = py;
          const s = baseWidth * 1.45;
          ctx.shadowColor = stroke.color;
          ctx.shadowBlur = s * 0.8;
          ctx.fillStyle = stroke.color;
          ctx.beginPath();
          ctx.moveTo(px, py + s * 0.45);
          ctx.bezierCurveTo(px - s * 0.7, py + s * 0.05, px - s * 0.65, py - s * 0.55, px, py - s * 0.18);
          ctx.bezierCurveTo(px + s * 0.65, py - s * 0.55, px + s * 0.7, py + s * 0.05, px, py + s * 0.45);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  // 2. Draggable 3D Stickers, Badges & Artistic Text
  if (stickers && stickers.length > 0) {
    for (const st of stickers) {
      const cx = st.x * w;
      const cy = st.y * h;
      const baseSize = minSide * 0.085 * st.scale;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((st.rotation * Math.PI) / 180);

      if (st.kind === "emoji") {
        ctx.font = `${Math.round(baseSize * 1.15)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(0,0,0,0.38)";
        ctx.shadowBlur = Math.round(baseSize * 0.24);
        ctx.shadowOffsetY = Math.round(baseSize * 0.08);
        ctx.fillText(st.content, 0, 0);
      } else if (st.kind === "badge") {
        const fontSize = Math.max(12, Math.round(baseSize * 0.34));
        ctx.font = `800 ${fontSize}px "Outfit", sans-serif`;
        const tw = ctx.measureText(st.content).width;
        const padX = fontSize * 0.9;
        const padY = fontSize * 0.48;
        const bw = tw + padX * 2;
        const bh = fontSize + padY * 2;

        ctx.shadowColor = "rgba(0,0,0,0.4)";
        ctx.shadowBlur = Math.round(fontSize * 0.8);
        ctx.shadowOffsetY = Math.round(fontSize * 0.25);

        ctx.fillStyle = st.color || "#f43f5e";
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
        ctx.fill();

        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = Math.max(1.5, fontSize * 0.11);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(st.content, 0, 1);
      } else {
        // Artistic Text Sticker
        const fontSize = Math.max(14, Math.round(baseSize * 0.56));
        const style = st.style || "glow";
        const accent = st.color || "#ffffff";
        ctx.font = `800 ${fontSize}px "Outfit", "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        if (style === "pill") {
          const tw = ctx.measureText(st.content).width;
          const bw = tw + fontSize * 1.3;
          const bh = fontSize * 1.55;
          ctx.fillStyle = "rgba(9, 9, 11, 0.78)";
          ctx.beginPath();
          ctx.roundRect(-bw / 2, -bh / 2, bw, bh, bh * 0.42);
          ctx.fill();
          ctx.fillStyle = accent;
          ctx.fillText(st.content, 0, 1);
        } else if (style === "neon") {
          ctx.shadowColor = accent;
          ctx.shadowBlur = fontSize * 0.65;
          ctx.strokeStyle = accent;
          ctx.lineWidth = Math.max(2, fontSize * 0.08);
          ctx.strokeText(st.content, 0, 0);
          ctx.fillStyle = "#ffffff";
          ctx.fillText(st.content, 0, 0);
        } else if (style === "comic") {
          ctx.lineWidth = Math.max(3, fontSize * 0.16);
          ctx.strokeStyle = "#09090b";
          ctx.lineJoin = "round";
          ctx.strokeText(st.content, 0, 0);
          ctx.fillStyle = accent;
          ctx.fillText(st.content, 0, 0);
        } else {
          ctx.shadowColor = "rgba(0,0,0,0.68)";
          ctx.shadowBlur = fontSize * 0.45;
          ctx.shadowOffsetY = fontSize * 0.1;
          ctx.fillStyle = accent;
          ctx.fillText(st.content, 0, 0);
        }
      }
      ctx.restore();
    }
  }
}

export function hasActiveCreativeOverlays(config: BeautyConfig): boolean {
  return (
    (config.stickers && config.stickers.length > 0) ||
    (config.doodles && config.doodles.length > 0)
  );
}
