import React, { useEffect, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BookmarkPlus,
  Download,
  Film,
  ImagePlus,
  Layers,
  Loader2,
  Wand2,
} from "lucide-react";
import { canvasToCompactJpeg, loadImageElement, renderBeautyCanvas } from "../lib/beautyEngine";
import type { CmsQuote } from "../lib/cmsService";
import { ensureAiPortraitMask, hasAiPortraitMask } from "../lib/cutoutEngine";
import { SAMPLE_ASSETS } from "../lib/filters";
import {
  DEFAULT_QUOTE_CONFIG,
  QUOTE_GRADIENT_BACKDROPS,
  renderQuoteCardCanvas,
  type QuoteBackdropPreset,
} from "../lib/quoteCardEngine";
import { shareOrDownloadBlob } from "../lib/videoExporter";
import type {
  AiQuoteSuggestion,
  BeautyConfig,
  QuoteCardConfig,
  QuoteColorTheme,
  QuoteFontStyle,
  QuoteTemplateId,
  SuperResScale,
  VideoAspectRatio,
} from "../types/studio";

interface QuoteCardStudioProps {
  editorImageUrl: string;
  editorBeautyConfig: BeautyConfig;
  cmsQuotes?: CmsQuote[];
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
  onSendToVideo: (quoteImageDataUrl: string, caption: string) => void;
  onNotify: (msg: string) => void;
}

type QuotePanelTab = "content" | "style" | "backdrop";

const TEMPLATES: Array<{ id: QuoteTemplateId; name: string }> = [
  { id: "editorial", name: "Tạp Chí" },
  { id: "glass", name: "Thẻ Kính" },
  { id: "paper", name: "Khung Giấy" },
  { id: "minimal", name: "Tối Giản" },
  { id: "split", name: "Nhật Ký" },
  { id: "cinema", name: "Điện Ảnh" },
];

const RATIOS: Array<{ id: VideoAspectRatio; label: string }> = [
  { id: "4:5", label: "4:5" },
  { id: "9:16", label: "9:16" },
  { id: "1:1", label: "1:1" },
  { id: "16:9", label: "16:9" },
];

const AI_THEMES = ["Chữa lành", "Động lực", "Cà phê", "Tình yêu", "Tự tin"];

const BUILTIN_QUOTES: AiQuoteSuggestion[] = [
  {
    text: "Bình yên không phải là không có sóng gió, mà là giữ được lòng nhẹ nhàng ngay giữa những ngày bận rộn nhất.",
    author: "Góc Nhỏ Hôm Nay",
    tag: "Chữa lành",
  },
  {
    text: "Hãy dịu dàng với bản thân thêm một chút, vì bạn cũng đang cố gắng rất nhiều mỗi ngày.",
    author: "Nhật Ký Đời Thường",
    tag: "Tự tin",
  },
  {
    text: "Một ly cà phê chậm, một chút nắng sớm ngoài hiên — đôi khi hạnh phúc chỉ giản đơn như vậy thôi.",
    author: "Sáng Thứ Bảy",
    tag: "Cà phê",
  },
];

export default function QuoteCardStudio({
  editorImageUrl,
  editorBeautyConfig,
  cmsQuotes = [],
  onSaveToJournal,
  onSendToVideo,
  onNotify,
}: QuoteCardStudioProps) {
  const [panelTab, setPanelTab] = useState<QuotePanelTab>("content");
  const [config, setConfig] = useState<QuoteCardConfig>({ ...DEFAULT_QUOTE_CONFIG });
  const [bgMode, setBgMode] = useState<"editor" | "custom" | "gradient">("editor");
  const [customBgUrl, setCustomBgUrl] = useState<string>(SAMPLE_ASSETS[1].url);
  const [selectedGradient, setSelectedGradient] = useState<QuoteBackdropPreset>(
    QUOTE_GRADIENT_BACKDROPS[0]
  );

  const [resolvedBg, setResolvedBg] = useState<HTMLImageElement | HTMLCanvasElement | null>(null);
  const [aiMaskVer, setAiMaskVer] = useState<number>(0);
  const [aiTheme, setAiTheme] = useState<string>("Chữa lành");
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiSuggestions, setAiSuggestions] = useState<AiQuoteSuggestion[]>(BUILTIN_QUOTES);
  const [exporting, setExporting] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgUploadRef = useRef<HTMLInputElement | null>(null);

  const mergedQuotes: AiQuoteSuggestion[] = [
    ...cmsQuotes.map((q) => ({ text: q.text, author: q.author, tag: q.tag })),
    ...aiSuggestions,
  ];

  useEffect(() => {
    let active = true;
    if (bgMode === "gradient") {
      setResolvedBg(null);
      return;
    }

    async function loadBg() {
      try {
        if (bgMode === "editor") {
          const img = await loadImageElement(editorImageUrl);
          if (!active) return;
          const graded = renderBeautyCanvas(
            img,
            { ...editorBeautyConfig, frameStyle: "none", captionOverlay: "" },
            { mode: "fast" }
          );
          setResolvedBg(graded);
        } else {
          const img = await loadImageElement(customBgUrl);
          if (!active) return;
          setResolvedBg(img);
        }
      } catch {
        if (active) setResolvedBg(null);
      }
    }

    loadBg();
    return () => {
      active = false;
    };
  }, [bgMode, editorImageUrl, editorBeautyConfig, customBgUrl]);

  // Run neural AI segmentation for crisp "Chữ Sau Người" foreground layering
  useEffect(() => {
    if (!config.depthTextBehind || bgMode === "gradient" || !resolvedBg) return;
    if (hasAiPortraitMask(resolvedBg)) return;
    let active = true;
    ensureAiPortraitMask(resolvedBg).then((ok) => {
      if (active && ok) setAiMaskVer((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, [config.depthTextBehind, bgMode, resolvedBg]);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      const rendered = renderQuoteCardCanvas(
        bgMode === "gradient" ? null : resolvedBg,
        selectedGradient,
        config,
        "preview"
      );
      const el = previewCanvasRef.current;
      if (el) {
        if (el.width !== rendered.width || el.height !== rendered.height) {
          el.width = rendered.width;
          el.height = rendered.height;
        }
        el.getContext("2d")?.drawImage(rendered, 0, 0);
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [resolvedBg, bgMode, selectedGradient, config, aiMaskVer]);

  const handleUploadBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomBgUrl(reader.result);
        setBgMode("custom");
        onNotify("Đã thay ảnh nền.");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const renderExportCanvasAsync = async (): Promise<HTMLCanvasElement> => {
    let highResBg: HTMLImageElement | HTMLCanvasElement | null = null;
    if (bgMode === "editor") {
      const img = await loadImageElement(editorImageUrl);
      highResBg = renderBeautyCanvas(
        img,
        { ...editorBeautyConfig, frameStyle: "none", captionOverlay: "" },
        { mode: "export" }
      );
    } else if (bgMode === "custom") {
      highResBg = await loadImageElement(customBgUrl);
    }
    if (config.depthTextBehind && highResBg && !hasAiPortraitMask(highResBg)) {
      await ensureAiPortraitMask(highResBg);
    }
    return renderQuoteCardCanvas(highResBg, selectedGradient, config, "export");
  };

  const handleExportQuote = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 25));
      const fullCanvas = await renderExportCanvasAsync();
      const blob = await new Promise<Blob>((resolve, reject) => {
        fullCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Không thể xuất thẻ Quote."))),
          "image/png",
          0.98
        );
      });
      const filename = `lumasnap-quote-${config.depthTextBehind ? "depth" : config.template}.png`;
      const res = await shareOrDownloadBlob(blob, filename, "Thẻ Quote LumaSnap Studio");
      onNotify(
        res === "shared"
          ? "Đã chia sẻ thẻ Quote."
          : `Đã lưu thẻ Quote ${fullCanvas.width}×${fullCanvas.height}.`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Lỗi xuất thẻ Quote.");
    } finally {
      setExporting(false);
    }
  };

  const handleSaveCardToJournal = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const fullCanvas = await renderExportCanvasAsync();
      await onSaveToJournal({
        imageDataUrl: canvasToCompactJpeg(fullCanvas, 1440, 0.94),
        thumbDataUrl: canvasToCompactJpeg(fullCanvas, 560, 0.84),
        caption: config.quoteText.trim().slice(0, 72) || "Thẻ Quote LumaSnap",
        mood: config.kickerTag.trim() || "Trích dẫn",
        filterName: config.depthTextBehind ? "Quote · Chữ Sau Người" : "Thẻ Quote",
        width: fullCanvas.width,
        height: fullCanvas.height,
        upscaled: 1,
      });
      onNotify("Đã lưu vào Nhật ký ảnh.");
    } finally {
      setSaving(false);
    }
  };

  const handleTurnIntoVideo = async () => {
    try {
      const fullCanvas = await renderExportCanvasAsync();
      onSendToVideo(canvasToCompactJpeg(fullCanvas, 1440, 0.94), "");
      onNotify("Đã chuyển sang xưởng Video.");
    } catch {
      onNotify("Không thể chuyển sang Video lúc này.");
    }
  };

  const handleAiGenerateQuotes = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    try {
      const imageDataUrl =
        bgMode !== "gradient" && resolvedBg ? canvasToCompactJpeg(resolvedBg, 440, 0.76) : undefined;
      const res = await fetch("/api/ai/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: aiTheme, imageDataUrl }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Không thể gợi ý quote.");
      const list = Array.isArray(json.quotes) ? (json.quotes as AiQuoteSuggestion[]) : [];
      if (list.length > 0) {
        setAiSuggestions(list);
        setConfig((prev) => ({
          ...prev,
          quoteText: list[0].text,
          author: list[0].author || prev.author,
          kickerTag: list[0].tag || prev.kickerTag,
        }));
        onNotify("AI đã viết 4 câu quote mới.");
      }
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Lỗi kết nối AI.");
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="h-[calc(100dvh-92px)] landscape:max-lg:h-[calc(100dvh-42px)] lg:h-[calc(100dvh-92px)] lg:min-h-[600px] flex flex-col landscape:max-lg:grid landscape:max-lg:grid-cols-[minmax(0,1fr)_280px] lg:grid lg:grid-cols-[224px_minmax(0,1fr)_336px] xl:grid-cols-[248px_minmax(0,1fr)_356px] lg:gap-4 overflow-hidden">
      <input
        ref={bgUploadRef}
        type="file"
        accept="image/*"
        onChange={handleUploadBg}
        className="hidden"
      />

      {/* DESKTOP LEFT COLUMN: Background Picker, Gradients & Card Templates */}
      <aside className="hidden lg:flex flex-col min-w-0 h-full bg-[#111115] border border-zinc-800/80 rounded-2xl overflow-hidden">
        <div className="shrink-0 p-3 border-b border-zinc-800/70 space-y-2">
          <h2 className="text-xs font-semibold text-zinc-200 tracking-tight">Ảnh nền & Bố cục</h2>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => bgUploadRef.current?.click()}
              className="h-8 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] font-medium text-zinc-100 flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
            >
              <ImagePlus className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>Tải nền</span>
            </button>
            <button
              type="button"
              onClick={() => setBgMode("editor")}
              className={`h-8 px-2 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                bgMode === "editor"
                  ? "bg-rose-500 text-white"
                  : "bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300"
              }`}
            >
              Ảnh đang sửa
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-3 space-y-4">
          {/* Card Templates */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-zinc-400">Mẫu bố cục</h3>
            <div className="grid grid-cols-2 gap-1.5">
              {TEMPLATES.map((tpl) => {
                const active = !config.depthTextBehind && config.template === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, template: tpl.id, depthTextBehind: false }))}
                    className={`h-8 px-2 rounded-lg text-[11px] font-medium truncate transition-colors ${
                      active
                        ? "bg-rose-500 text-white"
                        : "bg-zinc-900 hover:bg-zinc-800 border border-zinc-800/70 text-zinc-300"
                    }`}
                  >
                    {tpl.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sample Portrait Backgrounds */}
          <div className="pt-3 border-t border-zinc-800/70 space-y-2">
            <h3 className="text-xs font-semibold text-zinc-400">Ảnh nền mẫu</h3>
            <div className="grid grid-cols-2 gap-2">
              {SAMPLE_ASSETS.map((sample) => {
                const active = bgMode === "custom" && customBgUrl === sample.url;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      setCustomBgUrl(sample.url);
                      setBgMode("custom");
                    }}
                    className={`relative aspect-[4/5] rounded-xl overflow-hidden border transition-all ${
                      active ? "border-rose-500 ring-2 ring-rose-500/35" : "border-zinc-800 hover:border-zinc-600"
                    }`}
                    title={sample.title}
                  >
                    <img
                      src={sample.url}
                      alt={sample.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Gradient Backdrops */}
          <div className="pt-3 border-t border-zinc-800/70 space-y-2">
            <h3 className="text-xs font-semibold text-zinc-400">Nền màu nghệ thuật</h3>
            <div className="grid grid-cols-4 gap-1.5">
              {QUOTE_GRADIENT_BACKDROPS.map((grad) => (
                <button
                  key={grad.id}
                  type="button"
                  onClick={() => {
                    setSelectedGradient(grad);
                    setBgMode("gradient");
                    setConfig((p) => ({
                      ...p,
                      depthTextBehind: false,
                      colorTheme: grad.id === "warm_paper" ? "ink" : p.colorTheme === "ink" ? "white" : p.colorTheme,
                    }));
                  }}
                  className={`aspect-square rounded-lg border-2 transition-transform hover:scale-105 ${
                    bgMode === "gradient" && selectedGradient.id === grad.id
                      ? "border-rose-500"
                      : "border-zinc-800"
                  }`}
                  style={{
                    background: `linear-gradient(135deg, ${grad.colors[0]}, ${grad.colors[1]}, ${grad.colors[2]})`,
                  }}
                  title={grad.name}
                  aria-label={grad.name}
                />
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* TOP (Mobile) / CENTER (Desktop): Always-Visible Quote Preview */}
      <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#09090b] lg:rounded-2xl lg:bg-[#111115] lg:border lg:border-zinc-800/80 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-1 px-2 lg:px-3.5 py-1.5 lg:py-2 lg:border-b lg:border-zinc-800/70 min-w-0">
          <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
            {RATIOS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, aspectRatio: r.id }))}
                className={`h-7 lg:h-8 px-1.5 lg:px-2 rounded-lg text-[11px] lg:text-xs font-mono-nums font-medium whitespace-nowrap ${
                  config.aspectRatio === r.id ? "bg-zinc-100 text-zinc-950" : "text-zinc-400 hover:text-white"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={bgMode === "gradient"}
              onClick={() => setConfig((prev) => ({ ...prev, depthTextBehind: !prev.depthTextBehind }))}
              className={`h-7 lg:h-8 px-2 lg:px-2.5 rounded-lg text-[11px] lg:text-xs font-medium flex items-center gap-1 whitespace-nowrap disabled:opacity-40 ${
                config.depthTextBehind && bgMode !== "gradient"
                  ? "bg-rose-500 text-white"
                  : "bg-zinc-900 text-zinc-200"
              }`}
              title="Đặt chữ sau người"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="landscape:max-lg:hidden">Sau Người</span>
            </button>

            <button
              type="button"
              onClick={handleSaveCardToJournal}
              disabled={saving}
              aria-label="Lưu Nhật Ký"
              className="hidden lg:flex w-8 h-8 rounded-lg bg-zinc-900 text-zinc-200 items-center justify-center"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleTurnIntoVideo}
              aria-label="Làm Video"
              className="hidden lg:flex w-8 h-8 rounded-lg bg-zinc-900 text-zinc-200 items-center justify-center"
            >
              <Film className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleExportQuote}
              disabled={exporting}
              className="h-7 lg:h-8 px-2.5 lg:px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[11px] lg:text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>Lưu</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center p-2 lg:p-5 overflow-hidden">
          <canvas
            ref={previewCanvasRef}
            className="max-w-full max-h-full w-auto h-auto rounded-xl shadow-2xl shadow-black/70 border border-zinc-800/70"
          />
        </div>
      </section>

      {/* BOTTOM (Portrait Compact Dock) / RIGHT (Landscape & Desktop Side Panel) */}
      <aside className="shrink-0 w-full min-w-0 landscape:max-lg:h-full lg:h-full bg-[#111115] border-t landscape:max-lg:border-t-0 landscape:max-lg:border-l lg:border border-zinc-800/80 lg:rounded-2xl flex flex-col overflow-hidden">
        <div className="order-1 landscape:max-lg:order-2 lg:order-2 p-2.5 lg:p-4 max-h-[185px] landscape:max-lg:max-h-none landscape:max-lg:flex-1 lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto studio-scroll space-y-2.5">
          {panelTab === "content" && (
            <>
              <textarea
                rows={2}
                maxLength={220}
                value={config.quoteText}
                onChange={(e) => setConfig((prev) => ({ ...prev, quoteText: e.target.value }))}
                placeholder="Nhập câu quote của bạn..."
                aria-label="Nội dung trích dẫn"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500 resize-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={40}
                  value={config.author}
                  onChange={(e) => setConfig((prev) => ({ ...prev, author: e.target.value }))}
                  placeholder="Tác giả / Chữ ký"
                  aria-label="Tác giả"
                  className="h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
                />
                <button
                  type="button"
                  onClick={handleAiGenerateQuotes}
                  disabled={aiLoading}
                  className="h-9 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-semibold text-rose-200 flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                  <span>{aiLoading ? "Đang viết..." : `AI (${aiTheme})`}</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {AI_THEMES.map((th) => (
                  <button
                    key={th}
                    type="button"
                    onClick={() => setAiTheme(th)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      aiTheme === th ? "bg-zinc-100 text-zinc-950" : "bg-zinc-900 text-zinc-400"
                    }`}
                  >
                    {th}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {mergedQuotes.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        quoteText: item.text,
                        author: item.author || prev.author,
                        kickerTag: item.tag || prev.kickerTag,
                      }))
                    }
                    className="max-w-[220px] shrink-0 text-left px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-[11px] text-zinc-300 truncate"
                  >
                    “{item.text}”
                  </button>
                ))}
              </div>
            </>
          )}

          {panelTab === "style" && (
            <>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, template: tpl.id, depthTextBehind: false }))}
                    className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                      !config.depthTextBehind && config.template === tpl.id
                        ? "bg-rose-500 text-white"
                        : "bg-zinc-900 text-zinc-300"
                    }`}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {([
                    { id: "serif" as QuoteFontStyle, label: "Serif" },
                    { id: "display" as QuoteFontStyle, label: "Đậm" },
                    { id: "clean" as QuoteFontStyle, label: "Nhẹ" },
                  ]).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, fontStyle: f.id }))}
                      className={`h-8 px-2.5 rounded-lg text-xs font-medium ${
                        config.fontStyle === f.id ? "bg-zinc-100 text-zinc-950" : "bg-zinc-900 text-zinc-400"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  {([
                    { id: "left" as const, icon: AlignLeft },
                    { id: "center" as const, icon: AlignCenter },
                    { id: "right" as const, icon: AlignRight },
                  ]).map((a) => {
                    const Icon = a.icon;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, textAlign: a.id }))}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          config.textAlign === a.id ? "bg-zinc-100 text-zinc-950" : "bg-zinc-900 text-zinc-400"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {([
                  { id: "white" as QuoteColorTheme, dot: "#ffffff" },
                  { id: "cream" as QuoteColorTheme, dot: "#faf3e8" },
                  { id: "gold" as QuoteColorTheme, dot: "#fde68a" },
                  { id: "ink" as QuoteColorTheme, dot: "#18181b" },
                ]).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, colorTheme: c.id }))}
                    className={`w-8 h-8 rounded-full border-2 shrink-0 ${
                      config.colorTheme === c.id ? "border-rose-500 scale-105" : "border-zinc-700"
                    }`}
                    style={{ backgroundColor: c.dot }}
                    aria-label={c.id}
                  />
                ))}
                <div className="flex-1 pl-2">
                  <input
                    type="range"
                    min={75}
                    max={135}
                    value={config.fontScale}
                    onChange={(e) => setConfig((p) => ({ ...p, fontScale: Number(e.target.value) }))}
                    className="studio-slider"
                    aria-label="Cỡ chữ"
                  />
                </div>
              </div>
            </>
          )}

          {panelTab === "backdrop" && (
            <>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                <button
                  type="button"
                  onClick={() => bgUploadRef.current?.click()}
                  className="w-11 h-11 rounded-xl bg-zinc-900 border border-dashed border-zinc-700 text-zinc-300 flex items-center justify-center shrink-0"
                  title="Tải ảnh riêng"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setBgMode("editor")}
                  className={`h-11 px-3 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 ${
                    bgMode === "editor" ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-300"
                  }`}
                >
                  Ảnh đang chỉnh
                </button>
                {SAMPLE_ASSETS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      setCustomBgUrl(sample.url);
                      setBgMode("custom");
                    }}
                    className={`w-11 h-11 rounded-xl overflow-hidden border-2 shrink-0 ${
                      bgMode === "custom" && customBgUrl === sample.url ? "border-rose-500" : "border-zinc-800"
                    }`}
                  >
                    <img
                      src={sample.url}
                      alt={sample.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
                {QUOTE_GRADIENT_BACKDROPS.map((grad) => (
                  <button
                    key={grad.id}
                    type="button"
                    onClick={() => {
                      setSelectedGradient(grad);
                      setBgMode("gradient");
                      setConfig((p) => ({
                        ...p,
                        depthTextBehind: false,
                        colorTheme: grad.id === "warm_paper" ? "ink" : p.colorTheme === "ink" ? "white" : p.colorTheme,
                      }));
                    }}
                    className={`w-11 h-11 rounded-xl border-2 shrink-0 ${
                      bgMode === "gradient" && selectedGradient.id === grad.id ? "border-rose-500" : "border-zinc-800"
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${grad.colors[0]}, ${grad.colors[1]}, ${grad.colors[2]})`,
                    }}
                    title={grad.name}
                  />
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] mb-1 text-zinc-400">
                    <span>Mờ nền</span>
                    <span className="font-mono-nums">{config.bgBlur}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={config.bgBlur}
                    onChange={(e) => setConfig((p) => ({ ...p, bgBlur: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-1 text-zinc-400">
                    <span>{config.depthTextBehind ? "Độ tách người" : "Phủ tối chữ"}</span>
                    <span className="font-mono-nums">
                      {config.depthTextBehind ? config.depthSensitivity : config.bgDim}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={config.depthTextBehind ? 25 : 0}
                    max={config.depthTextBehind ? 75 : 85}
                    value={config.depthTextBehind ? config.depthSensitivity : config.bgDim}
                    onChange={(e) =>
                      setConfig((p) =>
                        p.depthTextBehind
                          ? { ...p, depthSensitivity: Number(e.target.value) }
                          : { ...p, bgDim: Number(e.target.value) }
                      )
                    }
                    className="studio-slider"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Compact 3-Tab Bar (Bottom in Portrait, Top in Landscape & Desktop) */}
        <div className="order-2 landscape:max-lg:order-1 lg:order-1 shrink-0 grid grid-cols-3 border-t landscape:max-lg:border-t-0 landscape:max-lg:border-b lg:border-t-0 lg:border-b border-zinc-800/80 bg-[#0d0d10]">
          {([
            { id: "content" as QuotePanelTab, label: "Nội Dung" },
            { id: "style" as QuotePanelTab, label: "Bố Cục & Chữ" },
            { id: "backdrop" as QuotePanelTab, label: "Ảnh Nền" },
          ]).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setPanelTab(t.id)}
              className={`relative h-[40px] text-xs font-medium transition-colors ${
                panelTab === t.id ? "text-rose-400" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {panelTab === t.id && (
                <span className="absolute top-0 landscape:max-lg:top-auto landscape:max-lg:bottom-0 lg:top-auto lg:bottom-0 inset-x-4 h-[2px] bg-rose-500 rounded-full" />
              )}
              {t.label}
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}
