import React, { useEffect, useRef, useState } from "react";
import {
  BookmarkPlus,
  CalendarDays,
  Download,
  Grid2x2,
  ImagePlus,
  LayoutPanelTop,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { canvasToCompactJpeg, loadImageElement } from "../lib/beautyEngine";
import { SAMPLE_ASSETS } from "../lib/filters";
import { shareOrDownloadBlob } from "../lib/videoExporter";
import type { SetlogEntry, SuperResScale } from "../types/studio";

export type CollageLayoutId =
  | "photobooth_4"
  | "grid_2x2"
  | "split_2h"
  | "split_2v"
  | "trio_3"
  | "monthly_recap";

type FrameThemeId = "obsidian" | "cream" | "peach" | "film35" | "minimal";

interface CollagePhotoboothModalProps {
  open: boolean;
  initialLayout?: CollageLayoutId;
  initialPhotos?: string[] | null;
  editorImageUrl: string;
  setlogEntries: SetlogEntry[];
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
  onNotify: (msg: string) => void;
}

const LAYOUT_OPTIONS: Array<{
  id: CollageLayoutId;
  label: string;
  slots: number;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "photobooth_4", label: "Photobooth 4-Cut", slots: 4, icon: LayoutPanelTop },
  { id: "monthly_recap", label: "Lịch Tổng Kết", slots: 6, icon: CalendarDays },
  { id: "grid_2x2", label: "Lưới 4 Ảnh", slots: 4, icon: Grid2x2 },
  { id: "trio_3", label: "3 Khung Tạp Chí", slots: 3, icon: Grid2x2 },
  { id: "split_2h", label: "2 Ảnh Ngang", slots: 2, icon: Grid2x2 },
  { id: "split_2v", label: "2 Ảnh Dọc", slots: 2, icon: Grid2x2 },
];

const FRAME_THEMES: Array<{
  id: FrameThemeId;
  label: string;
  bg: string;
  text: string;
  sub: string;
  swatch: string;
}> = [
  { id: "obsidian", label: "Đen Studio", bg: "#0c0c10", text: "#ffffff", sub: "#a1a1aa", swatch: "#18181b" },
  { id: "cream", label: "Kem Giấy", bg: "#f6efe5", text: "#18181b", sub: "#71717a", swatch: "#f6efe5" },
  { id: "peach", label: "Hồng Đào", bg: "#ffe4e8", text: "#881337", sub: "#be123c", swatch: "#fda4af" },
  { id: "film35", label: "Phim 35mm", bg: "#111114", text: "#fbbf24", sub: "#a1a1aa", swatch: "#f59e0b" },
  { id: "minimal", label: "Trắng Sạch", bg: "#ffffff", text: "#18181b", sub: "#71717a", swatch: "#ffffff" },
];

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh) return;
  const sc = Math.max(w / sw, h / sh);
  const dw = sw * sc;
  const dh = sh * sc;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

export default function CollagePhotoboothModal({
  open,
  initialLayout = "photobooth_4",
  initialPhotos,
  editorImageUrl,
  setlogEntries,
  onClose,
  onSaveToJournal,
  onNotify,
}: CollagePhotoboothModalProps) {
  const [layout, setLayout] = useState<CollageLayoutId>(initialLayout);
  const [themeId, setThemeId] = useState<FrameThemeId>("obsidian");
  const [titleText, setTitleText] = useState<string>("LumaSnap Moment");
  const [cornerRadius, setCornerRadius] = useState<number>(14);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [loadedImgs, setLoadedImgs] = useState<HTMLImageElement[]>([]);
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setLayout(initialLayout);
      if (initialLayout === "monthly_recap") {
        const now = new Date();
        setTitleText(`Tổng Kết Tháng ${String(now.getMonth() + 1).padStart(2, "0")} · ${now.getFullYear()}`);
      } else {
        setTitleText("LumaSnap 4-Cut");
      }
      if (initialPhotos && initialPhotos.length > 0) {
        setPhotoUrls(initialPhotos.slice(0, 6));
      } else {
        // Pre-populate slots smoothly from current photo + journal + curated samples
        const seedPool: string[] = [
          editorImageUrl,
          ...setlogEntries.map((e) => e.imageDataUrl),
          ...SAMPLE_ASSETS.map((s) => s.url),
        ];
        const unique = Array.from(new Set(seedPool)).slice(0, 6);
        setPhotoUrls((prev) => (prev.length >= 4 ? prev : unique));
      }
    }
  }, [open, initialLayout, initialPhotos, editorImageUrl, setlogEntries]);

  useEffect(() => {
    if (!open || photoUrls.length === 0) return;
    let active = true;
    Promise.all(
      photoUrls.slice(0, 6).map((url) => loadImageElement(url).catch(() => null))
    ).then((imgs) => {
      if (!active) return;
      setLoadedImgs(imgs.filter((i): i is HTMLImageElement => i !== null));
    });
    return () => {
      active = false;
    };
  }, [open, photoUrls]);

  const renderCollageCanvas = (scale: 1 | 2): HTMLCanvasElement => {
    const theme = FRAME_THEMES.find((t) => t.id === themeId) ?? FRAME_THEMES[0];
    const now = new Date();
    const dateStamp = `${String(now.getDate()).padStart(2, "0")}.${String(
      now.getMonth() + 1
    ).padStart(2, "0")}.${now.getFullYear()}`;

    let baseW = 540;
    let baseH = 720;
    if (layout === "photobooth_4") {
      baseW = 360;
      baseH = 980;
    } else if (layout === "monthly_recap") {
      baseW = 540;
      baseH = 720;
    } else if (layout === "grid_2x2") {
      baseW = 600;
      baseH = 660;
    } else if (layout === "split_2h") {
      baseW = 640;
      baseH = 440;
    } else if (layout === "split_2v") {
      baseW = 540;
      baseH = 760;
    } else if (layout === "trio_3") {
      baseW = 600;
      baseH = 680;
    }

    const w = baseW * scale;
    const h = baseH * scale;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // Background fill
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, w, h);

    // Optional Film 35mm side sprocket holes
    if (themeId === "film35") {
      const holeW = 10 * scale;
      const holeH = 16 * scale;
      const step = 32 * scale;
      ctx.fillStyle = "#27272a";
      for (let y = 16 * scale; y < h - 20 * scale; y += step) {
        ctx.beginPath();
        ctx.roundRect(7 * scale, y, holeW, holeH, 3 * scale);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(w - 17 * scale, y, holeW, holeH, 3 * scale);
        ctx.fill();
      }
    }

    const padX = (themeId === "film35" ? 26 : 20) * scale;
    const padTop = 20 * scale;
    const gap = 12 * scale;
    const rad = cornerRadius * scale;
    const getImg = (idx: number) => loadedImgs[idx % Math.max(1, loadedImgs.length)];

    if (loadedImgs.length > 0) {
      if (layout === "photobooth_4") {
        const footerH = 88 * scale;
        const slotW = w - padX * 2;
        const slotH = (h - padTop - footerH - gap * 3) / 4;
        for (let i = 0; i < 4; i++) {
          drawCover(ctx, getImg(i), padX, padTop + i * (slotH + gap), slotW, slotH, rad);
        }
        ctx.fillStyle = theme.text;
        ctx.font = `700 ${17 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(titleText.trim() || "LumaSnap 4-Cut", w / 2, h - 46 * scale);
        ctx.fillStyle = theme.sub;
        ctx.font = `500 ${11 * scale}px "JetBrains Mono", monospace`;
        ctx.fillText(`${dateStamp} · PHOTOBOOTH`, w / 2, h - 22 * scale);
      } else if (layout === "monthly_recap") {
        const headerH = 96 * scale;
        ctx.fillStyle = theme.text;
        ctx.font = `700 ${22 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "left";
        ctx.fillText(titleText.trim() || `Tháng ${now.getMonth() + 1} · ${now.getFullYear()}`, padX, 46 * scale);
        ctx.fillStyle = theme.sub;
        ctx.font = `500 ${11 * scale}px "JetBrains Mono", monospace`;
        ctx.fillText("TỔNG KẾT KHOẢNH KHẮC · LUMASNAP STUDIO", padX, 70 * scale);

        // Weekday strip
        const days = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
        ctx.font = `600 ${10 * scale}px "JetBrains Mono", monospace`;
        const colW = (w - padX * 2) / 7;
        days.forEach((d, idx) => {
          ctx.fillText(d, padX + idx * colW + 4 * scale, 92 * scale);
        });

        // 2 rows × 3 editorial calendar photo tiles
        const gridTop = headerH + 14 * scale;
        const footerH = 44 * scale;
        const cellW = (w - padX * 2 - gap * 2) / 3;
        const cellH = (h - gridTop - footerH - gap) / 2;
        const sampleDays = ["04", "09", "14", "19", "24", "28"];
        for (let i = 0; i < 6; i++) {
          const col = i % 3;
          const row = Math.floor(i / 3);
          const x = padX + col * (cellW + gap);
          const y = gridTop + row * (cellH + gap);
          drawCover(ctx, getImg(i), x, y, cellW, cellH, rad);
          // Subtle date badge inside each recap tile
          ctx.fillStyle = "rgba(9, 9, 11, 0.68)";
          ctx.beginPath();
          ctx.roundRect(x + 8 * scale, y + 8 * scale, 28 * scale, 20 * scale, 6 * scale);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = `600 ${10 * scale}px "JetBrains Mono", monospace`;
          ctx.textAlign = "center";
          ctx.fillText(sampleDays[i], x + 22 * scale, y + 21 * scale);
        }

        ctx.fillStyle = theme.sub;
        ctx.textAlign = "center";
        ctx.font = `500 ${11 * scale}px "JetBrains Mono", monospace`;
        ctx.fillText(dateStamp, w / 2, h - 16 * scale);
      } else if (layout === "grid_2x2") {
        const footerH = 56 * scale;
        const cellW = (w - padX * 2 - gap) / 2;
        const cellH = (h - padTop - footerH - gap) / 2;
        for (let i = 0; i < 4; i++) {
          const col = i % 2;
          const row = Math.floor(i / 2);
          drawCover(ctx, getImg(i), padX + col * (cellW + gap), padTop + row * (cellH + gap), cellW, cellH, rad);
        }
        ctx.fillStyle = theme.text;
        ctx.font = `600 ${14 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(`${titleText.trim() || "LumaSnap"} · ${dateStamp}`, w / 2, h - 22 * scale);
      } else if (layout === "trio_3") {
        const footerH = 56 * scale;
        const usableH = h - padTop - footerH;
        const topH = usableH * 0.56;
        const botH = usableH - topH - gap;
        const halfW = (w - padX * 2 - gap) / 2;
        drawCover(ctx, getImg(0), padX, padTop, w - padX * 2, topH, rad);
        drawCover(ctx, getImg(1), padX, padTop + topH + gap, halfW, botH, rad);
        drawCover(ctx, getImg(2), padX + halfW + gap, padTop + topH + gap, halfW, botH, rad);
        ctx.fillStyle = theme.text;
        ctx.font = `600 ${14 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(`${titleText.trim() || "LumaSnap"} · ${dateStamp}`, w / 2, h - 22 * scale);
      } else if (layout === "split_2h") {
        const footerH = 48 * scale;
        const halfW = (w - padX * 2 - gap) / 2;
        const cellH = h - padTop - footerH;
        drawCover(ctx, getImg(0), padX, padTop, halfW, cellH, rad);
        drawCover(ctx, getImg(1), padX + halfW + gap, padTop, halfW, cellH, rad);
        ctx.fillStyle = theme.text;
        ctx.font = `600 ${13 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(`${titleText.trim() || "LumaSnap"} · ${dateStamp}`, w / 2, h - 18 * scale);
      } else {
        const footerH = 52 * scale;
        const cellH = (h - padTop - footerH - gap) / 2;
        drawCover(ctx, getImg(0), padX, padTop, w - padX * 2, cellH, rad);
        drawCover(ctx, getImg(1), padX, padTop + cellH + gap, w - padX * 2, cellH, rad);
        ctx.fillStyle = theme.text;
        ctx.font = `600 ${14 * scale}px "Outfit", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(`${titleText.trim() || "LumaSnap"} · ${dateStamp}`, w / 2, h - 20 * scale);
      }
    }

    return c;
  };

  useEffect(() => {
    if (!open || loadedImgs.length === 0) return;
    const rendered = renderCollageCanvas(1);
    const el = previewCanvasRef.current;
    if (el) {
      el.width = rendered.width;
      el.height = rendered.height;
      el.getContext("2d")?.drawImage(rendered, 0, 0);
    }
  }, [open, layout, themeId, titleText, cornerRadius, loadedImgs]);

  if (!open) return null;

  const handleUploadPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 6);
    if (files.length === 0) return;
    Promise.all(
      files.map(
        (file) =>
          new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
            reader.readAsDataURL(file);
          })
      )
    ).then((urls) => {
      const valid = urls.filter(Boolean);
      if (valid.length > 0) {
        setPhotoUrls((prev) => [...valid, ...prev].slice(0, 6));
        onNotify(`Đã thêm ${valid.length} ảnh vào khung ghép.`);
      }
    });
    e.target.value = "";
  };

  const handleExport = async () => {
    if (exporting || loadedImgs.length === 0) return;
    setExporting(true);
    try {
      const fullCanvas = renderCollageCanvas(2);
      const blob = await new Promise<Blob>((resolve, reject) => {
        fullCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Không thể xuất ảnh ghép."))),
          "image/png",
          0.98
        );
      });
      const res = await shareOrDownloadBlob(
        blob,
        `lumasnap-${layout}.png`,
        "Ảnh Photobooth & Ghép từ LumaSnap Studio"
      );
      onNotify(
        res === "shared"
          ? "Đã chia sẻ ảnh ghép."
          : `Đã lưu ảnh ${fullCanvas.width}×${fullCanvas.height}.`
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSaveJournal = async () => {
    if (saving || loadedImgs.length === 0) return;
    setSaving(true);
    try {
      const fullCanvas = renderCollageCanvas(2);
      await onSaveToJournal({
        imageDataUrl: canvasToCompactJpeg(fullCanvas, 1440, 0.94),
        thumbDataUrl: canvasToCompactJpeg(fullCanvas, 560, 0.84),
        caption: titleText.trim() || "Photobooth LumaSnap",
        mood: layout === "monthly_recap" ? "Tổng kết" : "Photobooth",
        filterName: layout === "photobooth_4" ? "Photobooth 4-Cut" : "Ghép Ảnh",
        width: fullCanvas.width,
        height: fullCanvas.height,
        upscaled: 1,
      });
      onNotify("Đã lưu vào Nhật ký ảnh.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-4xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] bg-[#111115] border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleUploadPhotos}
          className="hidden"
        />

        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-zinc-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-rose-400" />
            <h2 className="text-sm font-semibold text-white">
              Photobooth 4-Cut · Ghép Ảnh · Tổng Kết Tháng
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSaveJournal}
              disabled={saving}
              className="h-8 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium flex items-center gap-1"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Nhật ký</span>
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="h-8 px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold flex items-center gap-1"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>Lưu HD</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Workspace */}
        <div className="flex-1 min-h-0 flex flex-col sm:grid sm:grid-cols-[minmax(0,1fr)_320px] overflow-hidden">
          {/* Preview Canvas */}
          <div className="flex-1 min-h-0 bg-[#09090b] flex items-center justify-center p-3 overflow-hidden">
            <canvas
              ref={previewCanvasRef}
              className="max-w-full max-h-full w-auto h-auto rounded-xl shadow-2xl shadow-black/70 border border-zinc-800/70"
            />
          </div>

          {/* Compact Controls */}
          <div className="shrink-0 sm:h-full bg-[#111115] border-t sm:border-t-0 sm:border-l border-zinc-800/80 p-3.5 space-y-3.5 overflow-y-auto studio-scroll max-h-[42dvh] sm:max-h-none">
            {/* Layouts */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-zinc-400">Kiểu bố cục</p>
              <div className="grid grid-cols-3 sm:grid-cols-2 gap-1.5">
                {LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLayout(opt.id)}
                    className={`h-8 px-2 rounded-lg text-[11px] font-medium truncate transition-colors ${
                      layout === opt.id
                        ? "bg-rose-500 text-white"
                        : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Frame Theme */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-zinc-400">Màu khung &amp; Chất liệu</p>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {FRAME_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setThemeId(th.id)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 border ${
                      themeId === th.id
                        ? "border-rose-500 bg-zinc-800 text-white"
                        : "border-zinc-800 bg-zinc-900 text-zinc-300"
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                      style={{ backgroundColor: th.swatch }}
                    />
                    <span>{th.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Photo Slots */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-medium text-zinc-400">
                  Ảnh trong khung ({photoUrls.length})
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Thêm ảnh</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {photoUrls.map((url, idx) => (
                  <div
                    key={`${url.slice(0, 24)}_${idx}`}
                    className="relative w-12 h-12 rounded-lg overflow-hidden border border-zinc-800 shrink-0 group"
                  >
                    <img src={url} alt="" className="w-full h-full object-cover" />
                    {photoUrls.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Xóa ảnh"
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 text-zinc-200 flex items-center justify-center"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Title & Radius */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Tiêu đề khung</label>
                <input
                  type="text"
                  maxLength={32}
                  value={titleText}
                  onChange={(e) => setTitleText(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Bo góc</span>
                  <span className="font-mono-nums">{cornerRadius}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={28}
                  value={cornerRadius}
                  onChange={(e) => setCornerRadius(Number(e.target.value))}
                  className="studio-slider mt-2"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
