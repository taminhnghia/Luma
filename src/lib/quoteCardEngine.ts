import type {
  QuoteCardConfig,
  QuoteColorTheme,
  QuoteFontStyle,
  VideoAspectRatio,
} from "../types/studio";
import { extractSubjectForegroundCanvas } from "./cutoutEngine";

const quoteDepthFgCache = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  { key: string; canvas: HTMLCanvasElement }
>();

export interface QuoteBackdropPreset {
  id: string;
  name: string;
  colors: [string, string, string];
}

export const QUOTE_GRADIENT_BACKDROPS: QuoteBackdropPreset[] = [
  { id: "obsidian", name: "Đêm Sâu", colors: ["#18181b", "#09090b", "#27272a"] },
  { id: "rose_dusk", name: "Hoàng Hôn Hồng", colors: ["#3b1522", "#160c13", "#5c2135"] },
  { id: "warm_espresso", name: "Cà Phê Rang", colors: ["#2b1f18", "#120d0a", "#473326"] },
  { id: "deep_pine", name: "Rừng Thông Đêm", colors: ["#122420", "#081210", "#1e3a34"] },
  { id: "slate_mist", name: "Sương Mù Xám", colors: ["#27303f", "#11161f", "#3a475c"] },
  { id: "warm_paper", name: "Giấy Kem Ấm", colors: ["#f5efe6", "#eae0d2", "#fdfaf5"] },
];

export const DEFAULT_QUOTE_CONFIG: QuoteCardConfig = {
  quoteText: "Bình yên không phải là không có sóng gió, mà là giữ được lòng nhẹ nhàng ngay giữa những ngày bận rộn nhất.",
  author: "LumaSnap Journal",
  kickerTag: "Ghi chú hôm nay",
  template: "editorial",
  aspectRatio: "4:5",
  fontStyle: "serif",
  textAlign: "left",
  colorTheme: "white",
  fontScale: 100,
  bgBlur: 2,
  bgDim: 42,
  bgWarmth: 4,
  showQuoteMark: true,
  showDate: true,
  depthTextBehind: false,
  depthSensitivity: 48,
};

export function getQuoteDimensions(
  aspectRatio: VideoAspectRatio,
  mode: "preview" | "export"
): { width: number; height: number } {
  const high = mode === "export";
  switch (aspectRatio) {
    case "9:16":
      return high ? { width: 1080, height: 1920 } : { width: 540, height: 960 };
    case "4:5":
      return high ? { width: 1080, height: 1350 } : { width: 540, height: 675 };
    case "1:1":
      return high ? { width: 1200, height: 1200 } : { width: 600, height: 600 };
    case "16:9":
      return high ? { width: 1920, height: 1080 } : { width: 768, height: 432 };
  }
}

function getFontFamily(style: QuoteFontStyle): string {
  if (style === "serif") return 'Georgia, "Times New Roman", serif';
  if (style === "display") return '"Outfit", "Plus Jakarta Sans", sans-serif';
  return '"Plus Jakarta Sans", system-ui, sans-serif';
}

function getTextPalette(theme: QuoteColorTheme): {
  primary: string;
  secondary: string;
  accent: string;
  line: string;
} {
  switch (theme) {
    case "cream":
      return {
        primary: "#faf3e8",
        secondary: "rgba(250, 243, 232, 0.74)",
        accent: "#f43f5e",
        line: "rgba(250, 243, 232, 0.28)",
      };
    case "gold":
      return {
        primary: "#fef3c7",
        secondary: "rgba(254, 243, 199, 0.76)",
        accent: "#f59e0b",
        line: "rgba(254, 243, 199, 0.3)",
      };
    case "ink":
      return {
        primary: "#18181b",
        secondary: "#52525b",
        accent: "#e11d48",
        line: "rgba(24, 24, 27, 0.16)",
      };
    default:
      return {
        primary: "#ffffff",
        secondary: "rgba(255, 255, 255, 0.76)",
        accent: "#f43f5e",
        line: "rgba(255, 255, 255, 0.28)",
      };
  }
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

function drawCoverBackground(
  ctx: CanvasRenderingContext2D,
  bgImage: HTMLImageElement | HTMLCanvasElement | null,
  gradientPreset: QuoteBackdropPreset | null,
  x: number,
  y: number,
  w: number,
  h: number,
  blurPx: number,
  warmth: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (bgImage) {
    const srcW = bgImage instanceof HTMLImageElement ? bgImage.naturalWidth || bgImage.width : bgImage.width;
    const srcH = bgImage instanceof HTMLImageElement ? bgImage.naturalHeight || bgImage.height : bgImage.height;
    if (srcW > 0 && srcH > 0) {
      // Overscan slightly when blurring so edges never reveal transparent halo
      const overscan = blurPx > 0 ? 1 + (blurPx / Math.min(w, h)) * 2.2 : 1;
      const sc = Math.max(w / srcW, h / srcH) * overscan;
      const dw = srcW * sc;
      const dh = srcH * sc;
      const dx = x + (w - dw) / 2;
      const dy = y + (h - dh) / 2;

      if (blurPx > 0) {
        ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
      }
      ctx.drawImage(bgImage, dx, dy, dw, dh);
      ctx.filter = "none";
    }
  } else {
    const colors = gradientPreset?.colors ?? QUOTE_GRADIENT_BACKDROPS[0].colors;
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(0.55, colors[1]);
    grad.addColorStop(1, colors[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // Subtle soft atmospheric light orb
    const orb = ctx.createRadialGradient(x + w * 0.2, y + h * 0.18, 0, x + w * 0.25, y + h * 0.22, Math.max(w, h) * 0.7);
    orb.addColorStop(0, "rgba(255, 255, 255, 0.09)");
    orb.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = orb;
    ctx.fillRect(x, y, w, h);
  }

  // Optional warm / cool tint wash
  if (warmth !== 0) {
    ctx.fillStyle =
      warmth > 0
        ? `rgba(255, 168, 92, ${((warmth / 30) * 0.14).toFixed(3)})`
        : `rgba(96, 165, 250, ${((Math.abs(warmth) / 30) * 0.14).toFixed(3)})`;
    ctx.fillRect(x, y, w, h);
  }

  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.replace(/\r/g, "").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [""];
}

function formatTodayStamp(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
}

/**
 * Renders a crisp high-resolution Quote Card onto a canvas with custom background photography.
 */
export function renderQuoteCardCanvas(
  bgImage: HTMLImageElement | HTMLCanvasElement | null,
  gradientPreset: QuoteBackdropPreset | null,
  config: QuoteCardConfig,
  mode: "preview" | "export" = "preview"
): HTMLCanvasElement {
  const { width: w, height: h } = getQuoteDimensions(config.aspectRatio, mode);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const minSide = Math.min(w, h);
  const scaleFactor = minSide / 600;
  const fontFamily = getFontFamily(config.fontStyle);
  const quoteRaw = config.quoteText.trim() || "Viết câu trích dẫn yêu thích của bạn tại đây.";
  const authorRaw = config.author.trim();
  const kickerRaw = config.kickerTag.trim();
  const dateStr = formatTodayStamp();

  const effectiveBlur = config.bgBlur * scaleFactor * 1.1;
  const dimAlpha = Math.max(0, Math.min(0.88, config.bgDim / 100));

  const template = config.template;

  // TEMPLATE 1: PAPER (Archival gallery card with photo top + clean paper typography below)
  if (template === "paper") {
    ctx.fillStyle = "#f6f3ee";
    ctx.fillRect(0, 0, w, h);

    const pad = Math.round(minSide * 0.068);
    const photoH = Math.round(h * 0.54);
    const photoW = w - pad * 2;

    ctx.save();
    roundRectPath(ctx, pad, pad, photoW, photoH, Math.round(minSide * 0.022));
    ctx.clip();
    drawCoverBackground(ctx, bgImage, gradientPreset, pad, pad, photoW, photoH, effectiveBlur * 0.5, config.bgWarmth);
    if (dimAlpha > 0.02) {
      ctx.fillStyle = `rgba(9, 9, 11, ${(dimAlpha * 0.45).toFixed(3)})`;
      ctx.fillRect(pad, pad, photoW, photoH);
    }
    ctx.restore();

    const textPalette = getTextPalette("ink");
    const bodyTop = pad + photoH + Math.round(minSide * 0.065);
    const maxTextW = w - pad * 2.2;
    const baseSize = Math.round(minSide * 0.044 * (config.fontScale / 100));
    const lineH = Math.round(baseSize * 1.48);

    ctx.fillStyle = textPalette.primary;
    ctx.font = `${config.fontStyle === "serif" ? "italic 500" : "600"} ${baseSize}px ${fontFamily}`;
    ctx.textBaseline = "top";
    ctx.textAlign = config.textAlign;

    const anchorX =
      config.textAlign === "center" ? w / 2 : config.textAlign === "right" ? w - pad : pad;

    const lines = wrapTextLines(ctx, quoteRaw, maxTextW);
    lines.forEach((line, i) => {
      ctx.fillText(line, anchorX, bodyTop + i * lineH, maxTextW);
    });

    // Footer line: Author · Date
    const footerY = h - pad - Math.round(minSide * 0.02);
    ctx.font = `500 ${Math.round(minSide * 0.024)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = textPalette.secondary;
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    const leftMeta = [authorRaw ? `— ${authorRaw}` : "", kickerRaw].filter(Boolean).join(" · ");
    if (leftMeta) ctx.fillText(leftMeta, pad, footerY);

    if (config.showDate) {
      ctx.textAlign = "right";
      ctx.font = `500 ${Math.round(minSide * 0.022)}px "JetBrains Mono", monospace`;
      ctx.fillText(dateStr, w - pad, footerY);
    }
    return canvas;
  }

  // TEMPLATE 2: SPLIT (Journal Split: crisp top photo + deep matte darkroom typography below)
  if (template === "split") {
    const splitH = Math.round(h * 0.54);
    drawCoverBackground(ctx, bgImage, gradientPreset, 0, 0, w, splitH, effectiveBlur * 0.4, config.bgWarmth);
    if (dimAlpha > 0) {
      ctx.fillStyle = `rgba(9, 9, 11, ${(dimAlpha * 0.35).toFixed(3)})`;
      ctx.fillRect(0, 0, w, splitH);
    }

    // Soft blend transition edge
    const seam = ctx.createLinearGradient(0, splitH - Math.round(h * 0.1), 0, splitH);
    seam.addColorStop(0, "rgba(12, 12, 15, 0)");
    seam.addColorStop(1, "rgba(12, 12, 15, 1)");
    ctx.fillStyle = seam;
    ctx.fillRect(0, splitH - Math.round(h * 0.1), w, Math.round(h * 0.1) + 2);

    ctx.fillStyle = "#0c0c0f";
    ctx.fillRect(0, splitH, w, h - splitH);

    const palette = getTextPalette(config.colorTheme === "ink" ? "white" : config.colorTheme);
    const pad = Math.round(minSide * 0.085);
    const maxTextW = w - pad * 2;
    const anchorX =
      config.textAlign === "center" ? w / 2 : config.textAlign === "right" ? w - pad : pad;

    let cursorY = splitH + Math.round(minSide * 0.045);

    if (kickerRaw) {
      ctx.font = `500 ${Math.round(minSide * 0.024)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = palette.secondary;
      ctx.textAlign = config.textAlign;
      ctx.textBaseline = "top";
      ctx.fillText(kickerRaw, anchorX, cursorY);
      cursorY += Math.round(minSide * 0.055);
    }

    const baseSize = Math.round(minSide * 0.046 * (config.fontScale / 100));
    const lineH = Math.round(baseSize * 1.45);
    ctx.font = `${config.fontStyle === "serif" ? "italic 500" : "600"} ${baseSize}px ${fontFamily}`;
    ctx.fillStyle = palette.primary;
    ctx.textAlign = config.textAlign;
    ctx.textBaseline = "top";
    const lines = wrapTextLines(ctx, quoteRaw, maxTextW);
    lines.forEach((line, i) => {
      ctx.fillText(line, anchorX, cursorY + i * lineH, maxTextW);
    });

    const footerY = h - Math.round(minSide * 0.065);
    ctx.fillStyle = palette.secondary;
    ctx.font = `500 ${Math.round(minSide * 0.024)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    if (authorRaw) ctx.fillText(`— ${authorRaw}`, pad, footerY);
    if (config.showDate) {
      ctx.textAlign = "right";
      ctx.font = `500 ${Math.round(minSide * 0.022)}px "JetBrains Mono", monospace`;
      ctx.fillText(dateStr, w - pad, footerY);
    }
    return canvas;
  }

  // FULL-BLEED BACKGROUND FOR EDITORIAL, GLASS, MINIMAL, CINEMA
  drawCoverBackground(ctx, bgImage, gradientPreset, 0, 0, w, h, effectiveBlur, config.bgWarmth);

  const palette = getTextPalette(config.colorTheme);
  const pad = Math.round(minSide * 0.088);

  // DEPTH TEXT-BEHIND-SUBJECT MODE (Magazine Cover Depth Effect)
  if (config.depthTextBehind && bgImage) {
    // 1. Measured contrast scrim behind the large typography
    const scrim = ctx.createLinearGradient(0, 0, 0, h);
    scrim.addColorStop(0, `rgba(9, 9, 11, ${Math.min(0.75, dimAlpha * 0.85 + 0.12).toFixed(3)})`);
    scrim.addColorStop(0.55, `rgba(9, 9, 11, ${(dimAlpha * 0.4).toFixed(3)})`);
    scrim.addColorStop(1, `rgba(9, 9, 11, ${Math.min(0.86, dimAlpha * 1.1 + 0.18).toFixed(3)})`);
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    // 2. Oversized bold editorial quote behind the portrait subject
    const maxTextW = w - pad * 1.6;
    const baseSize = Math.round(minSide * 0.072 * (config.fontScale / 100));
    const lineH = Math.round(baseSize * 1.18);
    ctx.font = `700 ${baseSize}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, quoteRaw, maxTextW);
    const startY = Math.round(h * 0.14);
    const anchorX =
      config.textAlign === "center" ? w / 2 : config.textAlign === "right" ? w - pad * 0.8 : pad * 0.8;

    ctx.save();
    ctx.fillStyle = palette.primary;
    ctx.globalAlpha = 0.94;
    ctx.textAlign = config.textAlign;
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = Math.round(minSide * 0.025);
    lines.slice(0, 5).forEach((line, i) => {
      ctx.fillText(line, anchorX, startY + i * lineH, maxTextW);
    });
    ctx.restore();

    // 3. Extract foreground subject cutout (cached per bg/size/sensitivity for instant 60fps typing)
    const fgKey = `${w}x${h}|${config.depthSensitivity}`;
    let fgSubject = quoteDepthFgCache.get(bgImage)?.key === fgKey ? quoteDepthFgCache.get(bgImage)!.canvas : null;
    if (!fgSubject) {
      fgSubject = extractSubjectForegroundCanvas(bgImage, w, h, {
        threshold: config.depthSensitivity,
        edgeFeather: 32,
        coverCrop: true,
      });
      quoteDepthFgCache.set(bgImage, { key: fgKey, canvas: fgSubject });
    }
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.38)";
    ctx.shadowBlur = Math.round(minSide * 0.02);
    ctx.drawImage(fgSubject, 0, 0);
    ctx.restore();

    // 4. Foreground subtle bottom gradient + clean author / kicker / date on top
    const footScrim = ctx.createLinearGradient(0, h * 0.78, 0, h);
    footScrim.addColorStop(0, "rgba(9,9,11,0)");
    footScrim.addColorStop(1, "rgba(9,9,11,0.78)");
    ctx.fillStyle = footScrim;
    ctx.fillRect(0, h * 0.78, w, h * 0.22);

    ctx.font = `500 ${Math.round(minSide * 0.025)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = palette.secondary;
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    const metaLeft = [kickerRaw, authorRaw ? `— ${authorRaw}` : ""].filter(Boolean).join(" · ");
    if (metaLeft) ctx.fillText(metaLeft, pad, h - pad * 0.75);
    if (config.showDate) {
      ctx.textAlign = "right";
      ctx.font = `500 ${Math.round(minSide * 0.023)}px "JetBrains Mono", monospace`;
      ctx.fillText(dateStr, w - pad, h - pad * 0.75);
    }
    return canvas;
  }

  if (template === "cinema") {
    // Subtle dark scrim over image
    ctx.fillStyle = `rgba(0, 0, 0, ${(dimAlpha * 0.65).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);

    // Classic widescreen cinema bars
    const barH = Math.round(h * 0.13);
    ctx.fillStyle = "#050507";
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);

    // Atmospheric subtitle gradient
    const subGrad = ctx.createLinearGradient(0, h - barH - Math.round(h * 0.28), 0, h - barH);
    subGrad.addColorStop(0, "rgba(0,0,0,0)");
    subGrad.addColorStop(1, "rgba(0,0,0,0.72)");
    ctx.fillStyle = subGrad;
    ctx.fillRect(0, h - barH - Math.round(h * 0.28), w, Math.round(h * 0.28));

    const maxTextW = w - pad * 1.8;
    const baseSize = Math.round(minSide * 0.043 * (config.fontScale / 100));
    const lineH = Math.round(baseSize * 1.42);
    ctx.font = `500 ${baseSize}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, quoteRaw, maxTextW);

    const blockH = lines.length * lineH;
    const startY = h - barH - blockH - Math.round(minSide * 0.055);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.85)";
    ctx.shadowBlur = Math.round(minSide * 0.018);
    ctx.fillStyle = config.colorTheme === "gold" ? "#fde68a" : "#ffffff";
    lines.forEach((line, i) => {
      ctx.fillText(line, w / 2, startY + i * lineH, maxTextW);
    });
    ctx.shadowBlur = 0;

    // Bottom letterbox credits & date
    ctx.fillStyle = "rgba(255,255,255,0.68)";
    ctx.font = `500 ${Math.round(minSide * 0.023)}px "JetBrains Mono", monospace`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const credit = [kickerRaw, authorRaw].filter(Boolean).join(" · ");
    if (credit) ctx.fillText(credit, pad, h - barH / 2);
    if (config.showDate) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#ff9f43";
      ctx.fillText(dateStr, w - pad, h - barH / 2);
    }
    return canvas;
  }

  if (template === "glass") {
    ctx.fillStyle = `rgba(9, 9, 11, ${(dimAlpha * 0.58).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);

    const cardW = w - pad * 1.65;
    const innerPad = Math.round(minSide * 0.075);
    const maxTextW = cardW - innerPad * 2;
    const baseSize = Math.round(minSide * 0.048 * (config.fontScale / 100));
    const lineH = Math.round(baseSize * 1.48);

    ctx.font = `${config.fontStyle === "serif" ? "italic 500" : "600"} ${baseSize}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, quoteRaw, maxTextW);
    const textH = lines.length * lineH;
    const metaExtra = (authorRaw || config.showDate ? Math.round(minSide * 0.09) : 0) + (kickerRaw ? Math.round(minSide * 0.06) : 0);
    const cardH = Math.min(h - pad * 2, textH + innerPad * 2 + metaExtra + Math.round(minSide * 0.05));
    const cardX = (w - cardW) / 2;
    const cardY = (h - cardH) / 2;
    const radius = Math.round(minSide * 0.046);

    ctx.save();
    roundRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.fillStyle = config.colorTheme === "ink" ? "rgba(250, 248, 245, 0.86)" : "rgba(15, 15, 20, 0.62)";
    ctx.fill();
    ctx.strokeStyle = config.colorTheme === "ink" ? "rgba(24, 24, 27, 0.14)" : "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = Math.max(1.5, scaleFactor * 1.5);
    ctx.stroke();
    ctx.restore();

    const anchorX =
      config.textAlign === "center"
        ? w / 2
        : config.textAlign === "right"
        ? cardX + cardW - innerPad
        : cardX + innerPad;

    let yCursor = cardY + innerPad;
    if (kickerRaw) {
      ctx.font = `500 ${Math.round(minSide * 0.025)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = palette.secondary;
      ctx.textAlign = config.textAlign;
      ctx.textBaseline = "top";
      ctx.fillText(kickerRaw, anchorX, yCursor);
      yCursor += Math.round(minSide * 0.06);
    }

    ctx.font = `${config.fontStyle === "serif" ? "italic 500" : "600"} ${baseSize}px ${fontFamily}`;
    ctx.fillStyle = palette.primary;
    ctx.textAlign = config.textAlign;
    ctx.textBaseline = "top";
    lines.forEach((line, i) => {
      ctx.fillText(line, anchorX, yCursor + i * lineH, maxTextW);
    });

    const footerY = cardY + cardH - innerPad;
    ctx.fillStyle = palette.secondary;
    ctx.font = `500 ${Math.round(minSide * 0.025)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = "bottom";
    ctx.textAlign = config.textAlign;
    const metaStr = [authorRaw ? `— ${authorRaw}` : "", config.showDate ? dateStr : ""]
      .filter(Boolean)
      .join("  ·  ");
    if (metaStr) ctx.fillText(metaStr, anchorX, footerY);

    return canvas;
  }

  if (template === "minimal") {
    ctx.fillStyle = `rgba(9, 9, 11, ${(dimAlpha * 0.85).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);

    const maxTextW = w - pad * 2.2;
    const baseSize = Math.round(minSide * 0.052 * (config.fontScale / 100));
    const lineH = Math.round(baseSize * 1.48);
    ctx.font = `${config.fontStyle === "serif" ? "italic 500" : "600"} ${baseSize}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, quoteRaw, maxTextW);

    const totalH = lines.length * lineH;
    const startY = (h - totalH) / 2;

    if (config.showQuoteMark) {
      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${Math.round(minSide * 0.14)}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText("“", w / 2, startY + Math.round(minSide * 0.025));
    }

    ctx.font = `${config.fontStyle === "serif" ? "italic 500" : "600"} ${baseSize}px ${fontFamily}`;
    ctx.fillStyle = palette.primary;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = Math.round(minSide * 0.02);
    lines.forEach((line, i) => {
      ctx.fillText(line, w / 2, startY + i * lineH, maxTextW);
    });
    ctx.shadowBlur = 0;

    // Hairline divider + author
    const divY = startY + totalH + Math.round(minSide * 0.055);
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = Math.max(1.5, scaleFactor * 1.5);
    ctx.beginPath();
    ctx.moveTo(w / 2 - Math.round(minSide * 0.06), divY);
    ctx.lineTo(w / 2 + Math.round(minSide * 0.06), divY);
    ctx.stroke();

    const subText = [authorRaw, config.showDate ? dateStr : ""].filter(Boolean).join(" · ");
    if (subText) {
      ctx.fillStyle = palette.secondary;
      ctx.font = `500 ${Math.round(minSide * 0.026)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(subText, w / 2, divY + Math.round(minSide * 0.036));
    }
    return canvas;
  }

  // DEFAULT TEMPLATE: EDITORIAL (Magazine full-bleed with measured contrast scrim)
  const scrim = ctx.createLinearGradient(0, 0, 0, h);
  scrim.addColorStop(0, `rgba(9, 9, 11, ${(dimAlpha * 0.55).toFixed(3)})`);
  scrim.addColorStop(0.42, `rgba(9, 9, 11, ${(dimAlpha * 0.25).toFixed(3)})`);
  scrim.addColorStop(1, `rgba(9, 9, 11, ${Math.min(0.92, dimAlpha * 1.35 + 0.22).toFixed(3)})`);
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, w, h);

  // Top quiet editorial header row
  ctx.font = `500 ${Math.round(minSide * 0.025)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = palette.secondary;
  ctx.textBaseline = "top";
  if (kickerRaw) {
    ctx.textAlign = "left";
    ctx.fillText(kickerRaw, pad, pad);
  }
  if (config.showDate) {
    ctx.textAlign = "right";
    ctx.font = `500 ${Math.round(minSide * 0.023)}px "JetBrains Mono", monospace`;
    ctx.fillText(dateStr, w - pad, pad);
  }

  // Bottom anchored quote block
  const maxTextW = w - pad * 2;
  const baseSize = Math.round(minSide * 0.054 * (config.fontScale / 100));
  const lineH = Math.round(baseSize * 1.42);
  ctx.font = `${config.fontStyle === "serif" ? "italic 500" : "600"} ${baseSize}px ${fontFamily}`;
  const lines = wrapTextLines(ctx, quoteRaw, maxTextW);

  const footerSpace = Math.round(minSide * 0.09);
  const blockH = lines.length * lineH;
  const quoteStartY = h - pad - footerSpace - blockH;

  const anchorX =
    config.textAlign === "center" ? w / 2 : config.textAlign === "right" ? w - pad : pad;

  if (config.showQuoteMark) {
    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${Math.round(minSide * 0.12)}px Georgia, serif`;
    ctx.textAlign = config.textAlign;
    ctx.textBaseline = "bottom";
    ctx.fillText("“", anchorX, quoteStartY + Math.round(minSide * 0.025));
  }

  ctx.font = `${config.fontStyle === "serif" ? "italic 500" : "600"} ${baseSize}px ${fontFamily}`;
  ctx.fillStyle = palette.primary;
  ctx.textAlign = config.textAlign;
  ctx.textBaseline = "top";
  lines.forEach((line, i) => {
    ctx.fillText(line, anchorX, quoteStartY + i * lineH, maxTextW);
  });

  // Clean hairline rule + Author
  const ruleY = h - pad - Math.round(minSide * 0.055);
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = Math.max(1.5, scaleFactor * 1.4);
  ctx.beginPath();
  ctx.moveTo(pad, ruleY);
  ctx.lineTo(w - pad, ruleY);
  ctx.stroke();

  if (authorRaw) {
    ctx.fillStyle = palette.secondary;
    ctx.font = `600 ${Math.round(minSide * 0.027)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = config.textAlign;
    ctx.textBaseline = "bottom";
    ctx.fillText(`— ${authorRaw}`, anchorX, h - pad);
  }

  return canvas;
}
