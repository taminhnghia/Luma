import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  BookmarkPlus,
  Download,
  Heart,
  IdCard,
  Loader2,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { canvasToCompactJpeg, loadImageElement } from "../lib/beautyEngine";
import { ensureAiPortraitMask, extractSubjectForegroundCanvas } from "../lib/cutoutEngine";
import { shareOrDownloadBlob } from "../lib/videoExporter";
import type { SuperResScale } from "../types/studio";

export type CreativeModeId = "id_photo" | "fan_merch" | "hole_punch" | "editorial_templates";

type IdBgId = "blue" | "white" | "red" | "gray" | "pastel_pink";
type IdOutfitId = "none" | "white_shirt" | "black_suit" | "gray_blazer";
type MerchStyleId = "keychain" | "photocard" | "magazine";
type PunchShapeId = "heart" | "star" | "arch" | "double_circle" | "film_frame";
type PunchOuterStyleId = "mono" | "paper" | "rose_blur" | "night";
type EditorialTemplateId =
  | "fashion_mag"
  | "autumn_lookbook"
  | "travel_postcard"
  | "boarding_pass"
  | "festive_card"
  | "gallery_poster";

interface CreativeStudioModalProps {
  open: boolean;
  initialMode?: CreativeModeId;
  sourceImageUrl: string;
  onClose: () => void;
  onSaveToJournal: (payload: {
    imageDataUrl: string;
    thumbDataUrl: string;
    caption: string;
    mood: string;
    filterName: string;
    width: number;
    height: number;
    upscaled: SuperResScale;
  }) => Promise<void>;
  onApplyToEditor?: (dataUrl: string) => void;
  onNotify: (msg: string) => void;
}

const ID_BG_OPTIONS: Array<{ id: IdBgId; label: string; top: string; bot: string; swatch: string }> = [
  { id: "blue", label: "Xanh 3×4", top: "#3b82f6", bot: "#1d4ed8", swatch: "#2563eb" },
  { id: "white", label: "Trắng 4×6", top: "#ffffff", bot: "#e2e8f0", swatch: "#f8fafc" },
  { id: "red", label: "Đỏ Visa", top: "#ef4444", bot: "#b91c1c", swatch: "#dc2626" },
  { id: "gray", label: "Xám CV", top: "#94a3b8", bot: "#475569", swatch: "#64748b" },
  { id: "pastel_pink", label: "Hồng Hàn", top: "#fce7f3", bot: "#f9a8d4", swatch: "#f472b6" },
];

const ID_OUTFIT_OPTIONS: Array<{ id: IdOutfitId; label: string }> = [
  { id: "none", label: "Giữ áo gốc" },
  { id: "white_shirt", label: "Sơ mi trắng" },
  { id: "black_suit", label: "Vest đen" },
  { id: "gray_blazer", label: "Blazer xám" },
];

const MERCH_STYLES: Array<{ id: MerchStyleId; label: string }> = [
  { id: "keychain", label: "Móc Khóa Acrylic" },
  { id: "photocard", label: "Thẻ Photocard" },
  { id: "magazine", label: "Bìa Tạp Chí" },
];

const PUNCH_SHAPES: Array<{ id: PunchShapeId; label: string }> = [
  { id: "heart", label: "Trái Tim" },
  { id: "star", label: "Ngôi Sao" },
  { id: "arch", label: "Cửa Vòm" },
  { id: "double_circle", label: "Vòng Đôi" },
  { id: "film_frame", label: "Khung Phim" },
];

const PUNCH_OUTERS: Array<{ id: PunchOuterStyleId; label: string }> = [
  { id: "mono", label: "Đen Trắng" },
  { id: "paper", label: "Giấy Kem" },
  { id: "rose_blur", label: "Mờ Hồng" },
  { id: "night", label: "Phim Tối" },
];

const EDITORIAL_TEMPLATES: Array<{
  id: EditorialTemplateId;
  label: string;
  defaultTitle: string;
  defaultSub: string;
  defaultMeta: string;
}> = [
  {
    id: "fashion_mag",
    label: "Bìa Tạp Chí",
    defaultTitle: "LUMIÈRE",
    defaultSub: "Ánh sáng & Phong cách đương đại",
    defaultMeta: "SỐ ĐẶC BIỆT · THÁNG 12",
  },
  {
    id: "autumn_lookbook",
    label: "Lookbook Thu",
    defaultTitle: "AUTUMN MUSE",
    defaultSub: "Bộ sưu tập dạo phố thanh lịch",
    defaultMeta: "LOOK 04 · SAIGON",
  },
  {
    id: "travel_postcard",
    label: "Postcard Du Lịch",
    defaultTitle: "ĐÀ LẠT",
    defaultSub: "Gửi chút nắng sớm và mùi thông xanh...",
    defaultMeta: "AIR MAIL · VIỆT NAM",
  },
  {
    id: "boarding_pass",
    label: "Vé Máy Bay",
    defaultTitle: "SGN → PQC",
    defaultSub: "Chuyến đi rực rỡ nắng biển",
    defaultMeta: "GATE A09 · SEAT 12A",
  },
  {
    id: "festive_card",
    label: "Thiệp Lễ Hội",
    defaultTitle: "MÙA LỄ HỘI",
    defaultSub: "Chúc những ngày cuối năm thật rực rỡ",
    defaultMeta: "FESTIVE EDITION · 2026",
  },
  {
    id: "gallery_poster",
    label: "Poster Triển Lãm",
    defaultTitle: "STILLNESS",
    defaultSub: "Triển lãm chân dung ánh sáng tự nhiên",
    defaultMeta: "GALLERY NO.08 · OPEN DAILY",
  },
];

function traceHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.beginPath();
  const topY = cy - size * 0.25;
  ctx.moveTo(cx, cy + size * 0.52);
  ctx.bezierCurveTo(cx - size * 0.68, cy + size * 0.14, cx - size * 0.64, topY - size * 0.34, cx, topY);
  ctx.bezierCurveTo(cx + size * 0.64, topY - size * 0.34, cx + size * 0.68, cy + size * 0.14, cx, cy + size * 0.52);
  ctx.closePath();
}

function traceStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, innerR: number, pts = 5) {
  ctx.beginPath();
  for (let i = 0; i < pts * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / pts - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function tracePunchShape(ctx: CanvasRenderingContext2D, shape: PunchShapeId, w: number, h: number) {
  const cx = w / 2;
  const cy = h * 0.46;
  const minS = Math.min(w, h);
  if (shape === "heart") {
    traceHeart(ctx, cx, cy, minS * 0.66);
  } else if (shape === "star") {
    traceStar(ctx, cx, cy, minS * 0.38, minS * 0.18, 5);
  } else if (shape === "arch") {
    const aw = w * 0.68;
    const ah = h * 0.66;
    const x0 = cx - aw / 2;
    const y0 = cy - ah / 2;
    const rad = aw / 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + ah);
    ctx.lineTo(x0, y0 + rad);
    ctx.arc(cx, y0 + rad, rad, Math.PI, 0, false);
    ctx.lineTo(x0 + aw, y0 + ah);
    ctx.closePath();
  } else if (shape === "double_circle") {
    ctx.beginPath();
    ctx.arc(cx - minS * 0.12, cy - minS * 0.04, minS * 0.27, 0, Math.PI * 2);
    ctx.arc(cx + minS * 0.14, cy + minS * 0.08, minS * 0.24, 0, Math.PI * 2);
  } else {
    const fw = w * 0.72;
    const fh = h * 0.56;
    ctx.beginPath();
    ctx.roundRect(cx - fw / 2, cy - fh / 2, fw, fh, Math.round(minS * 0.03));
  }
}

function drawSuitCollar(
  ctx: CanvasRenderingContext2D,
  outfit: IdOutfitId,
  w: number,
  h: number
) {
  if (outfit === "none") return;
  const shoulderY = h * 0.78;
  const neckW = w * 0.22;
  const cx = w / 2;

  ctx.save();
  // Soft shadow under collar
  ctx.shadowColor = "rgba(0,0,0,0.22)";
  ctx.shadowBlur = Math.round(w * 0.025);

  // Shirt base
  ctx.fillStyle = "#f8fafc";
  ctx.beginPath();
  ctx.moveTo(cx - neckW * 0.55, shoulderY - h * 0.03);
  ctx.quadraticCurveTo(cx, shoulderY + h * 0.04, cx + neckW * 0.55, shoulderY - h * 0.03);
  ctx.lineTo(w * 0.96, h * 0.92);
  ctx.lineTo(w * 0.96, h + 10);
  ctx.lineTo(w * 0.04, h + 10);
  ctx.lineTo(w * 0.04, h * 0.92);
  ctx.closePath();
  ctx.fill();

  // Crisp folded white shirt collar triangles
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = Math.max(1.5, w * 0.004);
  ctx.beginPath();
  ctx.moveTo(cx - neckW * 0.55, shoulderY - h * 0.035);
  ctx.lineTo(cx, shoulderY + h * 0.065);
  ctx.lineTo(cx - neckW * 0.85, shoulderY + h * 0.07);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx + neckW * 0.55, shoulderY - h * 0.035);
  ctx.lineTo(cx, shoulderY + h * 0.065);
  ctx.lineTo(cx + neckW * 0.85, shoulderY + h * 0.07);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (outfit === "black_suit" || outfit === "gray_blazer") {
    const jacketColor = outfit === "black_suit" ? "#18181b" : "#475569";
    const lapelColor = outfit === "black_suit" ? "#27272a" : "#64748b";

    // Left jacket body
    ctx.fillStyle = jacketColor;
    ctx.beginPath();
    ctx.moveTo(cx - neckW * 0.72, shoulderY - h * 0.01);
    ctx.lineTo(cx - neckW * 0.14, h + 10);
    ctx.lineTo(-10, h + 10);
    ctx.lineTo(-10, h * 0.88);
    ctx.quadraticCurveTo(w * 0.14, shoulderY + h * 0.03, cx - neckW * 0.72, shoulderY - h * 0.01);
    ctx.closePath();
    ctx.fill();

    // Right jacket body
    ctx.beginPath();
    ctx.moveTo(cx + neckW * 0.72, shoulderY - h * 0.01);
    ctx.lineTo(cx + neckW * 0.14, h + 10);
    ctx.lineTo(w + 10, h + 10);
    ctx.lineTo(w + 10, h * 0.88);
    ctx.quadraticCurveTo(w * 0.86, shoulderY + h * 0.03, cx + neckW * 0.72, shoulderY - h * 0.01);
    ctx.closePath();
    ctx.fill();

    // Subtle tailored lapels
    ctx.fillStyle = lapelColor;
    ctx.beginPath();
    ctx.moveTo(cx - neckW * 0.72, shoulderY - h * 0.01);
    ctx.lineTo(cx - neckW * 1.15, shoulderY + h * 0.11);
    ctx.lineTo(cx - neckW * 0.18, h + 10);
    ctx.lineTo(cx - neckW * 0.14, h + 10);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + neckW * 0.72, shoulderY - h * 0.01);
    ctx.lineTo(cx + neckW * 1.15, shoulderY + h * 0.11);
    ctx.lineTo(cx + neckW * 0.18, h + 10);
    ctx.lineTo(cx + neckW * 0.14, h + 10);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export default function CreativeStudioModal({
  open,
  initialMode = "id_photo",
  sourceImageUrl,
  onClose,
  onSaveToJournal,
  onApplyToEditor,
  onNotify,
}: CreativeStudioModalProps) {
  const [mode, setMode] = useState<CreativeModeId>(initialMode);
  const [srcImg, setSrcImg] = useState<HTMLImageElement | null>(null);
  const [maskReady, setMaskReady] = useState<boolean>(false);
  const [loadingMask, setLoadingMask] = useState<boolean>(false);

  // ID Photo state
  const [idBg, setIdBg] = useState<IdBgId>("blue");
  const [idOutfit, setIdOutfit] = useState<IdOutfitId>("white_shirt");
  const [idPrintSheet, setIdPrintSheet] = useState<boolean>(false);
  const [idZoom, setIdZoom] = useState<number>(106);
  const [idOffsetY, setIdOffsetY] = useState<number>(0);

  // Fan Merch state
  const [merchStyle, setMerchStyle] = useState<MerchStyleId>("keychain");
  const [merchTitle, setMerchTitle] = useState<string>("LUMASNAP STAR");
  const [merchTag, setMerchTag] = useState<string>("LIMITED EDITION · 2026");

  // Hole Punch state
  const [punchShape, setPunchShape] = useState<PunchShapeId>("heart");
  const [punchOuter, setPunchOuter] = useState<PunchOuterStyleId>("mono");
  const [punchCaption, setPunchCaption] = useState<string>("Keep This Moment");

  // Editorial Magazine / Lookbook / Postcard Templates state
  const [editorialTpl, setEditorialTpl] = useState<EditorialTemplateId>("fashion_mag");
  const [edTitle, setEdTitle] = useState<string>("LUMIÈRE");
  const [edSub, setEdSub] = useState<string>("Ánh sáng & Phong cách đương đại");
  const [edMeta, setEdMeta] = useState<string>("SỐ ĐẶC BIỆT · THÁNG 12");

  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const previewRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (open) setMode(initialMode);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open || !sourceImageUrl) return;
    let active = true;
    setLoadingMask(true);
    loadImageElement(sourceImageUrl)
      .then(async (img) => {
        if (!active) return;
        setSrcImg(img);
        await ensureAiPortraitMask(img);
        if (active) {
          setMaskReady(true);
          setLoadingMask(false);
        }
      })
      .catch(() => {
        if (active) setLoadingMask(false);
      });
    return () => {
      active = false;
    };
  }, [open, sourceImageUrl]);

  const renderSingleIdCard = (img: HTMLImageElement, w: number, h: number): HTMLCanvasElement => {
    const card = document.createElement("canvas");
    card.width = w;
    card.height = h;
    const ctx = card.getContext("2d")!;

    const bgOpt = ID_BG_OPTIONS.find((b) => b.id === idBg) ?? ID_BG_OPTIONS[0];
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, bgOpt.top);
    grad.addColorStop(1, bgOpt.bot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle center studio softbox halo behind head
    const halo = ctx.createRadialGradient(w * 0.5, h * 0.36, 0, w * 0.5, h * 0.38, w * 0.72);
    halo.addColorStop(0, "rgba(255,255,255,0.22)");
    halo.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    const fg = extractSubjectForegroundCanvas(img, w, h, {
      threshold: 50,
      edgeFeather: 28,
      coverCrop: true,
      maskSource: img,
    });

    const zoomScale = idZoom / 100;
    const dw = w * zoomScale;
    const dh = h * zoomScale;
    const dx = (w - dw) / 2;
    const dy = (h - dh) / 2 + (idOffsetY / 100) * h * 0.25;

    ctx.drawImage(fg, dx, dy, dw, dh);
    drawSuitCollar(ctx, idOutfit, w, h);
    return card;
  };

  const renderCreativeCanvas = (scale: 1 | 2): HTMLCanvasElement | null => {
    if (!srcImg) return null;

    if (mode === "id_photo") {
      if (!idPrintSheet) {
        return renderSingleIdCard(srcImg, 450 * scale, 600 * scale);
      }
      // Print-ready 4x6 sheet containing 8 crisp 3x4 ID photos
      const sheetW = 900 * scale;
      const sheetH = 600 * scale;
      const sheet = document.createElement("canvas");
      sheet.width = sheetW;
      sheet.height = sheetH;
      const sCtx = sheet.getContext("2d")!;
      sCtx.fillStyle = "#ffffff";
      sCtx.fillRect(0, 0, sheetW, sheetH);

      const card = renderSingleIdCard(srcImg, 210 * scale, 280 * scale);
      const padX = 16 * scale;
      const padY = 14 * scale;
      const gapX = 10 * scale;
      const gapY = 12 * scale;
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 4; c++) {
          const x = padX + c * (card.width + gapX);
          const y = padY + r * (card.height + gapY);
          sCtx.drawImage(card, x, y);
          sCtx.strokeStyle = "rgba(148,163,184,0.45)";
          sCtx.lineWidth = scale;
          sCtx.strokeRect(x, y, card.width, card.height);
        }
      }
      return sheet;
    }

    const w = 540 * scale;
    const h = 675 * scale;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;

    if (mode === "fan_merch") {
      const fg = extractSubjectForegroundCanvas(srcImg, w, h, {
        threshold: 50,
        edgeFeather: 24,
        coverCrop: true,
        maskSource: srcImg,
      });

      if (merchStyle === "keychain") {
        // Dark velvet studio showcase backdrop
        const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, h * 0.72);
        bg.addColorStop(0, "#2e1a36");
        bg.addColorStop(0.6, "#14111c");
        bg.addColorStop(1, "#09090b");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Metal keyring loop at top
        ctx.save();
        ctx.strokeStyle = "#e4e4e7";
        ctx.lineWidth = 6 * scale;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.11, 24 * scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#d4d4d8";
        ctx.fillRect(w * 0.5 - 5 * scale, h * 0.145, 10 * scale, 22 * scale);
        ctx.restore();

        // Acrylic die-cut charm frame
        const padX = w * 0.12;
        const padY = h * 0.17;
        const cw = w * 0.76;
        const ch = h * 0.7;

        ctx.save();
        ctx.shadowColor = "rgba(244, 63, 94, 0.35)";
        ctx.shadowBlur = 28 * scale;
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.beginPath();
        ctx.roundRect(padX, padY, cw, ch, 34 * scale);
        ctx.fill();
        ctx.restore();

        // Holographic pastel inner card
        const holo = ctx.createLinearGradient(padX, padY, padX + cw, padY + ch);
        holo.addColorStop(0, "#fbcfe8");
        holo.addColorStop(0.5, "#ddd6fe");
        holo.addColorStop(1, "#bae6fd");
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(padX + 8 * scale, padY + 8 * scale, cw - 16 * scale, ch - 16 * scale, 28 * scale);
        ctx.clip();
        ctx.fillStyle = holo;
        ctx.fillRect(padX, padY, cw, ch);

        // White die-cut silhouette behind subject
        const sil = document.createElement("canvas");
        sil.width = w;
        sil.height = h;
        const sc = sil.getContext("2d")!;
        sc.drawImage(fg, 0, 0);
        sc.globalCompositeOperation = "source-in";
        sc.fillStyle = "#ffffff";
        sc.fillRect(0, 0, w, h);

        const imgX = padX + 10 * scale;
        const imgY = padY + 20 * scale;
        const imgW = cw - 20 * scale;
        const imgH = ch - 30 * scale;
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          ctx.drawImage(sil, imgX + Math.cos(ang) * 5 * scale, imgY + Math.sin(ang) * 5 * scale, imgW, imgH);
        }
        ctx.drawImage(fg, imgX, imgY, imgW, imgH);

        // Acrylic specular gloss streak
        const shine = ctx.createLinearGradient(padX, padY, padX + cw * 0.7, padY + ch * 0.6);
        shine.addColorStop(0, "rgba(255,255,255,0.45)");
        shine.addColorStop(0.35, "rgba(255,255,255,0.06)");
        shine.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = shine;
        ctx.fillRect(padX, padY, cw, ch);
        ctx.restore();

        // Bottom acrylic name pill
        ctx.save();
        ctx.fillStyle = "rgba(9,9,11,0.82)";
        ctx.beginPath();
        ctx.roundRect(w * 0.2, h * 0.79, w * 0.6, 36 * scale, 18 * scale);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${16 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(merchTitle.trim() || "LUMASNAP STAR", w * 0.5, h * 0.79 + 18 * scale, w * 0.54);
        ctx.restore();
      } else if (merchStyle === "photocard") {
        // Collectible Idol Photocard
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#1e1b4b");
        bg.addColorStop(0.5, "#4c1d95");
        bg.addColorStop(1, "#831843");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Holographic shimmer frame
        const m = 28 * scale;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(m, m, w - m * 2, h - m * 2, 26 * scale);
        ctx.clip();

        // Soft cover background photo
        const sw = srcImg.naturalWidth || srcImg.width;
        const sh = srcImg.naturalHeight || srcImg.height;
        const sc = Math.max(w / sw, h / sh);
        ctx.filter = "blur(8px) brightness(0.72) saturate(1.25)";
        ctx.drawImage(srcImg, (w - sw * sc) / 2, (h - sh * sc) / 2, sw * sc, sh * sc);
        ctx.filter = "none";

        // Crisp cutout subject
        ctx.drawImage(fg, 0, 12 * scale, w, h);

        // Bottom holographic gradient bar
        const botGrad = ctx.createLinearGradient(0, h * 0.7, 0, h - m);
        botGrad.addColorStop(0, "rgba(9,9,11,0)");
        botGrad.addColorStop(1, "rgba(9,9,11,0.88)");
        ctx.fillStyle = botGrad;
        ctx.fillRect(m, h * 0.68, w - m * 2, h * 0.32);

        ctx.fillStyle = "#fda4af";
        ctx.font = `700 ${11 * scale}px "JetBrains Mono", monospace`;
        ctx.textAlign = "left";
        ctx.fillText(merchTag.trim() || "LIMITED EDITION · 2026", m + 20 * scale, h - m - 52 * scale);

        ctx.fillStyle = "#ffffff";
        ctx.font = `800 ${26 * scale}px "Outfit", sans-serif`;
        ctx.fillText(merchTitle.trim() || "LUMASNAP STAR", m + 20 * scale, h - m - 22 * scale, w - m * 2 - 40 * scale);
        ctx.restore();

        // Rainbow foil border stroke
        const foil = ctx.createLinearGradient(m, m, w - m, h - m);
        foil.addColorStop(0, "#f9a8d4");
        foil.addColorStop(0.5, "#fde68a");
        foil.addColorStop(1, "#93c5fd");
        ctx.strokeStyle = foil;
        ctx.lineWidth = 4 * scale;
        ctx.beginPath();
        ctx.roundRect(m, m, w - m * 2, h - m * 2, 26 * scale);
        ctx.stroke();
      } else {
        // Editorial Magazine Cover with Depth Text Behind Subject!
        const sw = srcImg.naturalWidth || srcImg.width;
        const sh = srcImg.naturalHeight || srcImg.height;
        const sc = Math.max(w / sw, h / sh);
        ctx.drawImage(srcImg, (w - sw * sc) / 2, (h - sh * sc) / 2, sw * sc, sh * sc);

        // Bold Magazine Masthead BEHIND subject
        ctx.save();
        ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
        ctx.font = `900 ${74 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.shadowColor = "rgba(0,0,0,0.35)";
        ctx.shadowBlur = 16 * scale;
        ctx.fillText((merchTitle.trim() || "LUMASNAP").toUpperCase(), w / 2, 24 * scale, w * 0.92);
        ctx.restore();

        // Foreground subject pops in front of masthead!
        ctx.drawImage(fg, 0, 0, w, h);

        // Issue metadata + headline
        ctx.save();
        ctx.fillStyle = "#fda4af";
        ctx.font = `700 ${12 * scale}px "JetBrains Mono", monospace`;
        ctx.textAlign = "left";
        ctx.fillText(merchTag.trim() || "SPECIAL ISSUE · 2026", 26 * scale, h - 54 * scale);
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${20 * scale}px "Outfit", sans-serif`;
        ctx.fillText("STAND OUT IN THE CROWD", 26 * scale, h - 26 * scale);
        ctx.restore();
      }

      // Sparkle star accents
      ctx.save();
      ctx.fillStyle = "#fef08a";
      traceStar(ctx, w * 0.84, h * 0.22, 14 * scale, 5 * scale, 4);
      ctx.fill();
      ctx.fillStyle = "#f9a8d4";
      traceStar(ctx, w * 0.16, h * 0.32, 11 * scale, 4 * scale, 4);
      ctx.fill();
      ctx.restore();

      return canvas;
    }

    if (mode === "editorial_templates") {
      const sw = srcImg.naturalWidth || srcImg.width;
      const sh = srcImg.naturalHeight || srcImg.height;
      const drawCover = (
        rx: number,
        ry: number,
        rw: number,
        rh: number,
        radius = 0
      ) => {
        ctx.save();
        if (radius > 0) {
          ctx.beginPath();
          ctx.roundRect(rx, ry, rw, rh, radius);
          ctx.clip();
        } else {
          ctx.beginPath();
          ctx.rect(rx, ry, rw, rh);
          ctx.clip();
        }
        const sc = Math.max(rw / sw, rh / sh);
        const dw = sw * sc;
        const dh = sh * sc;
        ctx.drawImage(srcImg, rx + (rw - dw) / 2, ry + (rh - dh) / 2, dw, dh);
        ctx.restore();
      };

      const titleTxt = (edTitle.trim() || "LUMIÈRE").toUpperCase();
      const subTxt = edSub.trim() || "Phong cách & Ánh sáng";
      const metaTxt = (edMeta.trim() || "EDITION 2026").toUpperCase();

      if (editorialTpl === "fashion_mag") {
        // High-fashion Magazine Cover with AI Subject popping in front of bold Masthead!
        drawCover(0, 0, w, h, 0);

        const topShade = ctx.createLinearGradient(0, 0, 0, h * 0.32);
        topShade.addColorStop(0, "rgba(0,0,0,0.45)");
        topShade.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = topShade;
        ctx.fillRect(0, 0, w, h * 0.32);

        // Editorial Masthead behind portrait cutout
        ctx.save();
        ctx.fillStyle = "rgba(255,255,255,0.96)";
        ctx.font = `900 ${86 * scale}px "Playfair Display", Georgia, serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(titleTxt, w / 2, 22 * scale, w * 0.92);
        ctx.restore();

        const fg = extractSubjectForegroundCanvas(srcImg, w, h, {
          threshold: 50,
          edgeFeather: 22,
          coverCrop: true,
          maskSource: srcImg,
        });
        ctx.drawImage(fg, 0, 0, w, h);

        // Bottom cover story + minimalist issue barcode
        const botShade = ctx.createLinearGradient(0, h * 0.68, 0, h);
        botShade.addColorStop(0, "rgba(0,0,0,0)");
        botShade.addColorStop(1, "rgba(0,0,0,0.78)");
        ctx.fillStyle = botShade;
        ctx.fillRect(0, h * 0.68, w, h * 0.32);

        ctx.save();
        ctx.fillStyle = "#fda4af";
        ctx.font = `700 ${11 * scale}px "JetBrains Mono", monospace`;
        ctx.textAlign = "left";
        ctx.fillText(metaTxt, 28 * scale, h - 78 * scale);

        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${23 * scale}px "Outfit", sans-serif`;
        ctx.fillText(subTxt, 28 * scale, h - 46 * scale, w * 0.68);

        // Stylized issue barcode on bottom-right
        const bx = w - 84 * scale;
        const by = h - 68 * scale;
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.fillRect(bx - 6 * scale, by - 6 * scale, 62 * scale, 46 * scale);
        ctx.fillStyle = "#111115";
        for (let i = 0; i < 12; i++) {
          const bw = (i % 3 === 0 ? 3 : 1.5) * scale;
          ctx.fillRect(bx + i * 4.2 * scale, by, bw, 32 * scale);
        }
        ctx.restore();
      } else if (editorialTpl === "autumn_lookbook") {
        // Warm Editorial Lookbook with color swatches & refined serif footer
        ctx.fillStyle = "#f4efe6";
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = "#78716c";
        ctx.font = `600 ${10 * scale}px "JetBrains Mono", monospace`;
        ctx.textAlign = "left";
        ctx.fillText(metaTxt, 32 * scale, 34 * scale);
        ctx.textAlign = "right";
        ctx.fillText("EDITORIAL LOOKBOOK", w - 32 * scale, 34 * scale);

        drawCover(32 * scale, 52 * scale, w - 64 * scale, h * 0.68, 12 * scale);

        // Palette swatch dots
        const swatches = ["#d6b296", "#8c5a44", "#3f3834", "#e7d8c9"];
        swatches.forEach((col, i) => {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(42 * scale + i * 20 * scale, h * 0.785, 6 * scale, 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.fillStyle = "#1c1917";
        ctx.font = `700 ${34 * scale}px "Playfair Display", Georgia, serif`;
        ctx.textAlign = "left";
        ctx.fillText(titleTxt, 32 * scale, h - 78 * scale, w - 64 * scale);

        ctx.fillStyle = "#57534e";
        ctx.font = `500 ${14 * scale}px "Outfit", sans-serif`;
        ctx.fillText(subTxt, 32 * scale, h - 42 * scale, w - 64 * scale);
      } else if (editorialTpl === "travel_postcard") {
        // Vintage Travel Postcard with airmail stripes, postage stamp & postmark seal
        ctx.fillStyle = "#faf5ec";
        ctx.fillRect(0, 0, w, h);

        // Airmail red/blue edge stripes top & bottom
        const stripeW = 24 * scale;
        for (let x = 0; x < w + stripeW; x += stripeW * 2) {
          ctx.fillStyle = "#e11d48";
          ctx.fillRect(x, 0, stripeW, 10 * scale);
          ctx.fillRect(x, h - 10 * scale, stripeW, 10 * scale);
          ctx.fillStyle = "#2563eb";
          ctx.fillRect(x + stripeW, 0, stripeW, 10 * scale);
          ctx.fillRect(x + stripeW, h - 10 * scale, stripeW, 10 * scale);
        }

        drawCover(28 * scale, 30 * scale, w - 56 * scale, h * 0.62, 10 * scale);

        // Postage stamp box on bottom-right
        const stX = w - 106 * scale;
        const stY = h * 0.69;
        ctx.save();
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 2 * scale;
        ctx.setLineDash([4 * scale, 3 * scale]);
        ctx.fillRect(stX, stY, 74 * scale, 84 * scale);
        ctx.strokeRect(stX, stY, 74 * scale, 84 * scale);
        ctx.setLineDash([]);
        ctx.fillStyle = "#f43f5e";
        ctx.fillRect(stX + 8 * scale, stY + 8 * scale, 58 * scale, 48 * scale);
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${10 * scale}px "JetBrains Mono", monospace`;
        ctx.textAlign = "center";
        ctx.fillText("POST", stX + 37 * scale, stY + 36 * scale);
        ctx.fillStyle = "#475569";
        ctx.font = `700 ${9 * scale}px "JetBrains Mono", monospace`;
        ctx.fillText("2026", stX + 37 * scale, stY + 72 * scale);

        // Circular postmark seal overlapping corner
        ctx.strokeStyle = "rgba(30,41,59,0.45)";
        ctx.lineWidth = 1.5 * scale;
        ctx.beginPath();
        ctx.arc(stX - 6 * scale, stY + 26 * scale, 26 * scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Destination title & handwritten note lines
        ctx.fillStyle = "#e11d48";
        ctx.font = `700 ${10 * scale}px "JetBrains Mono", monospace`;
        ctx.textAlign = "left";
        ctx.fillText(metaTxt, 32 * scale, h * 0.71);

        ctx.fillStyle = "#0f172a";
        ctx.font = `800 ${32 * scale}px "Outfit", sans-serif`;
        ctx.fillText(titleTxt, 32 * scale, h * 0.785, w * 0.62);

        ctx.fillStyle = "#475569";
        ctx.font = `500 ${14 * scale}px "Outfit", sans-serif`;
        ctx.fillText(subTxt, 32 * scale, h * 0.855, w * 0.64);
      } else if (editorialTpl === "boarding_pass") {
        // Sleek Modern Airline Boarding Pass
        const bgGrad = ctx.createLinearGradient(0, 0, w, h);
        bgGrad.addColorStop(0, "#0f172a");
        bgGrad.addColorStop(1, "#1e1b4b");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        const px = 28 * scale;
        const py = 28 * scale;
        const pw = w - 56 * scale;
        const ph = h - 56 * scale;

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, 24 * scale);
        ctx.fill();

        // Rose top header strip
        ctx.fillStyle = "#f43f5e";
        ctx.beginPath();
        ctx.roundRect(px, py, pw, 62 * scale, [24 * scale, 24 * scale, 0, 0]);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${13 * scale}px "JetBrains Mono", monospace`;
        ctx.textAlign = "left";
        ctx.fillText("LUMASNAP AIRWAYS · BOARDING PASS", px + 22 * scale, py + 36 * scale);

        // Route headline
        ctx.fillStyle = "#0f172a";
        ctx.font = `900 ${36 * scale}px "Outfit", sans-serif`;
        ctx.fillText(titleTxt, px + 22 * scale, py + 114 * scale, pw - 44 * scale);

        ctx.fillStyle = "#64748b";
        ctx.font = `600 ${12 * scale}px "JetBrains Mono", monospace`;
        ctx.fillText(metaTxt, px + 22 * scale, py + 142 * scale);

        // Perforated ticket tear line
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 2 * scale;
        ctx.setLineDash([6 * scale, 6 * scale]);
        ctx.beginPath();
        ctx.moveTo(px + 16 * scale, py + 164 * scale);
        ctx.lineTo(px + pw - 16 * scale, py + 164 * scale);
        ctx.stroke();
        ctx.setLineDash([]);

        // Portrait window inside boarding pass
        drawCover(px + 20 * scale, py + 184 * scale, pw - 40 * scale, ph - 248 * scale, 16 * scale);

        ctx.fillStyle = "#334155";
        ctx.font = `600 ${14 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(subTxt, w / 2, py + ph - 26 * scale, pw - 44 * scale);
      } else if (editorialTpl === "festive_card") {
        // Warm Crimson & Gold Holiday Greeting Card
        const fest = ctx.createLinearGradient(0, 0, 0, h);
        fest.addColorStop(0, "#4c0519");
        fest.addColorStop(0.5, "#881337");
        fest.addColorStop(1, "#2a0714");
        ctx.fillStyle = fest;
        ctx.fillRect(0, 0, w, h);

        // Double golden hairline frame
        ctx.strokeStyle = "rgba(253, 224, 71, 0.72)";
        ctx.lineWidth = 2 * scale;
        ctx.strokeRect(20 * scale, 20 * scale, w - 40 * scale, h - 40 * scale);
        ctx.strokeStyle = "rgba(253, 224, 71, 0.35)";
        ctx.strokeRect(28 * scale, 28 * scale, w - 56 * scale, h - 56 * scale);

        // Arch photo window
        const aw = w - 96 * scale;
        const ah = h * 0.58;
        const ax = 48 * scale;
        const ay = 54 * scale;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(ax, ay, aw, ah, [aw / 2, aw / 2, 16 * scale, 16 * scale]);
        ctx.clip();
        const sc = Math.max(aw / sw, ah / sh);
        ctx.drawImage(srcImg, ax + (aw - sw * sc) / 2, ay + (ah - sh * sc) / 2, sw * sc, sh * sc);
        ctx.restore();

        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 2.5 * scale;
        ctx.beginPath();
        ctx.roundRect(ax, ay, aw, ah, [aw / 2, aw / 2, 16 * scale, 16 * scale]);
        ctx.stroke();

        // Sparkle stars
        ctx.fillStyle = "#fef08a";
        traceStar(ctx, 74 * scale, 78 * scale, 12 * scale, 4.5 * scale, 4);
        ctx.fill();
        traceStar(ctx, w - 74 * scale, 96 * scale, 10 * scale, 3.8 * scale, 4);
        ctx.fill();

        ctx.fillStyle = "#fde68a";
        ctx.font = `700 ${11 * scale}px "JetBrains Mono", monospace`;
        ctx.textAlign = "center";
        ctx.fillText(metaTxt, w / 2, h - 134 * scale);

        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${34 * scale}px "Playfair Display", Georgia, serif`;
        ctx.fillText(titleTxt, w / 2, h - 90 * scale, w - 88 * scale);

        ctx.fillStyle = "#fecdd3";
        ctx.font = `500 ${14 * scale}px "Outfit", sans-serif`;
        ctx.fillText(subTxt, w / 2, h - 52 * scale, w - 88 * scale);
      } else {
        // Minimalist Museum Exhibition Gallery Poster
        ctx.fillStyle = "#111114";
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = "#f4f4f5";
        ctx.font = `800 ${46 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "left";
        ctx.fillText(titleTxt, 34 * scale, 72 * scale, w - 68 * scale);

        ctx.fillStyle = "#a1a1aa";
        ctx.font = `600 ${11 * scale}px "JetBrains Mono", monospace`;
        ctx.fillText(metaTxt, 36 * scale, 98 * scale);

        drawCover(34 * scale, 122 * scale, w - 68 * scale, h - 208 * scale, 4 * scale);

        ctx.strokeStyle = "rgba(255,255,255,0.22)";
        ctx.lineWidth = scale;
        ctx.beginPath();
        ctx.moveTo(34 * scale, h - 62 * scale);
        ctx.lineTo(w - 34 * scale, h - 62 * scale);
        ctx.stroke();

        ctx.fillStyle = "#e4e4e7";
        ctx.font = `500 ${14 * scale}px "Outfit", sans-serif`;
        ctx.fillText(subTxt, 34 * scale, h - 32 * scale, w - 68 * scale);
      }

      return canvas;
    }

    // MODE: HOLE PUNCH ART
    const sw = srcImg.naturalWidth || srcImg.width;
    const sh = srcImg.naturalHeight || srcImg.height;
    const sc = Math.max(w / sw, h / sh);
    const dx = (w - sw * sc) / 2;
    const dy = (h - sh * sc) / 2;

    // 1. Draw outer textured/styled layer
    ctx.save();
    if (punchOuter === "mono") {
      ctx.filter = "grayscale(100%) contrast(1.15) brightness(0.62)";
      ctx.drawImage(srcImg, dx, dy, sw * sc, sh * sc);
    } else if (punchOuter === "paper") {
      ctx.fillStyle = "#f5ede2";
      ctx.fillRect(0, 0, w, h);
    } else if (punchOuter === "rose_blur") {
      ctx.filter = `blur(${16 * scale}px) brightness(0.75) saturate(1.2)`;
      ctx.drawImage(srcImg, dx, dy, sw * sc, sh * sc);
      ctx.filter = "none";
      ctx.fillStyle = "rgba(244, 63, 94, 0.22)";
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = "#0b0b0f";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    // 2. Punched crisp inner window revealing vibrant full-color photo
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.48)";
    ctx.shadowBlur = 24 * scale;
    ctx.shadowOffsetY = 8 * scale;
    ctx.fillStyle = "#ffffff";
    tracePunchShape(ctx, punchShape, w, h);
    ctx.fill();
    ctx.restore();

    ctx.save();
    tracePunchShape(ctx, punchShape, w, h);
    ctx.clip();
    ctx.drawImage(srcImg, dx, dy, sw * sc, sh * sc);
    ctx.restore();

    // Crisp cut-paper rim stroke
    ctx.save();
    tracePunchShape(ctx, punchShape, w, h);
    ctx.strokeStyle = punchOuter === "paper" ? "rgba(24,24,27,0.18)" : "rgba(255,255,255,0.85)";
    ctx.lineWidth = 4 * scale;
    ctx.stroke();
    ctx.restore();

    // Footer caption & date
    const isLight = punchOuter === "paper";
    ctx.fillStyle = isLight ? "#18181b" : "#ffffff";
    ctx.font = `700 ${20 * scale}px "Outfit", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(punchCaption.trim() || "Keep This Moment", w / 2, h - 54 * scale, w * 0.85);

    const now = new Date();
    const stamp = `${String(now.getDate()).padStart(2, "0")}.${String(now.getMonth() + 1).padStart(2, "0")}.${now.getFullYear()} · LUMASNAP`;
    ctx.fillStyle = isLight ? "#71717a" : "rgba(255,255,255,0.68)";
    ctx.font = `600 ${11 * scale}px "JetBrains Mono", monospace`;
    ctx.fillText(stamp, w / 2, h - 26 * scale);

    return canvas;
  };

  useEffect(() => {
    if (!open || !srcImg || !previewRef.current) return;
    const rendered = renderCreativeCanvas(1);
    if (!rendered) return;
    const target = previewRef.current;
    target.width = rendered.width;
    target.height = rendered.height;
    target.getContext("2d")!.drawImage(rendered, 0, 0);
  });

  if (!open) return null;

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const hd = renderCreativeCanvas(2);
      if (!hd) throw new Error("Chưa có ảnh nguồn.");
      const blob = await new Promise<Blob>((resolve, reject) => {
        hd.toBlob((b) => (b ? resolve(b) : reject(new Error("Lỗi xuất ảnh."))), "image/png");
      });
      await shareOrDownloadBlob(blob, `lumasnap-${mode}-${Date.now()}.png`, "LumaSnap Creative Studio");
      onNotify("Đã tải ảnh sáng tạo HD xuống máy.");
    } catch {
      onNotify("Không thể xuất ảnh lúc này.");
    } finally {
      setExporting(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const hd = renderCreativeCanvas(2);
      if (!hd) throw new Error("Chưa có ảnh nguồn.");
      const label =
        mode === "id_photo"
          ? "Ảnh Thẻ Chuẩn Pro"
          : mode === "fan_merch"
          ? merchTitle || "Fan Merch"
          : mode === "editorial_templates"
          ? edTitle || "Template Tạp Chí"
          : punchCaption || "Hole Punch Art";
      await onSaveToJournal({
        imageDataUrl: canvasToCompactJpeg(hd, 1600, 0.93),
        thumbDataUrl: canvasToCompactJpeg(hd, 560, 0.84),
        caption: label,
        mood: mode === "id_photo" ? "Ảnh Thẻ" : "Sáng Tạo",
        filterName: label,
        width: hd.width,
        height: hd.height,
        upscaled: 2,
      });
      onNotify("Đã lưu vào Nhật ký ảnh.");
    } catch {
      onNotify("Không thể lưu Nhật ký.");
    } finally {
      setSaving(false);
    }
  };

  const handleSendToEditor = () => {
    if (!onApplyToEditor) return;
    const hd = renderCreativeCanvas(2);
    if (!hd) return;
    onApplyToEditor(canvasToCompactJpeg(hd, 1600, 0.94));
    onClose();
    onNotify("Đã mở sang phòng chỉnh ảnh 4K.");
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-4xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] bg-[#111115] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-zinc-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-rose-400" />
            <h2 className="text-sm sm:text-base font-bold text-white">
              Xưởng Sáng Tạo (Tạp Chí · Ảnh Thẻ · Fan Merch · Hole Punch)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="shrink-0 px-4 py-2 border-b border-zinc-800/60 bg-[#0d0d10] grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {([
            { id: "editorial_templates" as CreativeModeId, label: "Tạp Chí & Postcard", icon: BookOpen },
            { id: "id_photo" as CreativeModeId, label: "Ảnh Thẻ Pro", icon: IdCard },
            { id: "fan_merch" as CreativeModeId, label: "Fan Merch", icon: Sparkles },
            { id: "hole_punch" as CreativeModeId, label: "Hole Punch", icon: Heart },
          ]).map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`h-9 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  active ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-400 hover:text-zinc-100"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Workspace */}
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_320px] overflow-hidden">
          {/* Preview Stage */}
          <div className="flex-1 min-h-0 bg-[#09090b] flex items-center justify-center p-3 overflow-hidden relative">
            {loadingMask && !maskReady && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-700 text-[11px] text-rose-300 flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>AI đang tách chân dung sắc nét...</span>
              </div>
            )}
            <canvas
              ref={previewRef}
              className="max-w-full max-h-full w-auto h-auto rounded-xl shadow-2xl border border-zinc-800/80"
            />
          </div>

          {/* Right Controls */}
          <div className="shrink-0 lg:h-full max-h-[42dvh] lg:max-h-none overflow-y-auto studio-scroll border-t lg:border-t-0 lg:border-l border-zinc-800/80 p-4 space-y-4">
            {mode === "id_photo" && (
              <>
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">Màu nền Ảnh Thẻ chuẩn</div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {ID_BG_OPTIONS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setIdBg(b.id)}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border ${
                          idBg === b.id
                            ? "bg-zinc-100 text-zinc-950 border-white"
                            : "bg-zinc-900 text-zinc-300 border-zinc-800"
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/20"
                          style={{ backgroundColor: b.swatch }}
                        />
                        <span>{b.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">Ghép trang phục lịch sự</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ID_OUTFIT_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setIdOutfit(o.id)}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border ${
                          idOutfit === o.id
                            ? "bg-rose-500 text-white border-rose-500"
                            : "bg-zinc-900 text-zinc-300 border-zinc-800"
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] text-zinc-300">
                    <span>Thu phóng chân dung</span>
                    <span className="font-mono-nums text-zinc-400">{idZoom}%</span>
                  </div>
                  <input
                    type="range"
                    min={88}
                    max={135}
                    value={idZoom}
                    onChange={(e) => setIdZoom(Number(e.target.value))}
                    className="studio-slider"
                  />
                  <div className="flex justify-between text-[11px] text-zinc-300">
                    <span>Căn lên / xuống</span>
                    <span className="font-mono-nums text-zinc-400">{idOffsetY}</span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    value={idOffsetY}
                    onChange={(e) => setIdOffsetY(Number(e.target.value))}
                    className="studio-slider"
                  />
                </div>

                <label className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 cursor-pointer">
                  <span className="text-xs font-medium text-zinc-200">Xếp sẵn tờ in 8 ảnh thẻ 3×4</span>
                  <input
                    type="checkbox"
                    checked={idPrintSheet}
                    onChange={(e) => setIdPrintSheet(e.target.checked)}
                    className="w-4 h-4 accent-rose-500"
                  />
                </label>
              </>
            )}

            {mode === "fan_merch" && (
              <>
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">Kiểu ấn phẩm Fan Merch</div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {MERCH_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setMerchStyle(st.id)}
                        className={`h-9 px-3 rounded-xl text-xs font-medium text-left border ${
                          merchStyle === st.id
                            ? "bg-rose-500/15 border-rose-500 text-white"
                            : "bg-zinc-900 border-zinc-800 text-zinc-300"
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300 block">Tên / Tiêu đề in lên thẻ</label>
                  <input
                    type="text"
                    maxLength={24}
                    value={merchTitle}
                    onChange={(e) => setMerchTitle(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300 block">Dòng phiên bản</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={merchTag}
                    onChange={(e) => setMerchTag(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
              </>
            )}

            {mode === "hole_punch" && (
              <>
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">Hình khuôn cắt Hole Punch</div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {PUNCH_SHAPES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setPunchShape(s.id)}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border ${
                          punchShape === s.id
                            ? "bg-rose-500 text-white border-rose-500"
                            : "bg-zinc-900 text-zinc-300 border-zinc-800"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">Lớp phủ viền ngoài</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PUNCH_OUTERS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setPunchOuter(o.id)}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border ${
                          punchOuter === o.id
                            ? "bg-zinc-100 text-zinc-950 border-white"
                            : "bg-zinc-900 text-zinc-300 border-zinc-800"
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300 block">Chú thích chân ảnh</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={punchCaption}
                    onChange={(e) => setPunchCaption(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
              </>
            )}

            {mode === "editorial_templates" && (
              <>
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">
                    Chọn mẫu Tạp chí, Lookbook &amp; Du lịch
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {EDITORIAL_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setEditorialTpl(tpl.id);
                          setEdTitle(tpl.defaultTitle);
                          setEdSub(tpl.defaultSub);
                          setEdMeta(tpl.defaultMeta);
                        }}
                        className={`h-9 px-2.5 rounded-xl text-[11px] font-semibold border transition-colors ${
                          editorialTpl === tpl.id
                            ? "bg-rose-500 text-white border-rose-500"
                            : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                        }`}
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300 block">
                    Tiêu đề chính / Điểm đến
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={edTitle}
                    onChange={(e) => setEdTitle(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300 block">
                    Dòng mô tả / Lời nhắn
                  </label>
                  <input
                    type="text"
                    maxLength={48}
                    value={edSub}
                    onChange={(e) => setEdSub(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300 block">
                    Nhãn số phát hành / Ngày tháng
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={edMeta}
                    onChange={(e) => setEdMeta(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
              </>
            )}

            {/* Action Buttons */}
            <div className="pt-2 border-t border-zinc-800/80 space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExport}
                  disabled={exporting}
                  className="flex-1 h-10 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  <span>Tải HD PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="h-10 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium flex items-center gap-1.5"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookmarkPlus className="w-4 h-4" />}
                  <span>Nhật ký</span>
                </button>
              </div>
              {onApplyToEditor && (
                <button
                  type="button"
                  onClick={handleSendToEditor}
                  className="w-full h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <Wand2 className="w-3.5 h-3.5 text-rose-400" />
                  <span>Đưa sang phòng chỉnh màu 4K</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
