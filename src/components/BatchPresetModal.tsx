import React, { useMemo, useRef, useState } from "react";
import {
  BookmarkPlus,
  Check,
  Download,
  Film,
  ImagePlus,
  Layers,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import { canvasToCompactJpeg, loadImageElement, renderBeautyCanvas } from "../lib/beautyEngine";
import { BEAUTY_QUICK_RECIPES, DEFAULT_BEAUTY_CONFIG, SAMPLE_ASSETS, getFilterById } from "../lib/filters";
import { shareOrDownloadBlob } from "../lib/videoExporter";
import type { BeautyConfig, PersonalPreset, SuperResScale } from "../types/studio";

interface BatchItem {
  id: string;
  name: string;
  sourceUrl: string;
  processedUrl?: string;
  thumbUrl?: string;
  width?: number;
  height?: number;
}

interface BatchPresetModalProps {
  open: boolean;
  onClose: () => void;
  currentConfig: BeautyConfig;
  personalPresets: PersonalPreset[];
  onSaveBatchToJournal: (
    items: Array<{
      imageDataUrl: string;
      thumbDataUrl: string;
      caption: string;
      mood: string;
      filterName: string;
      width: number;
      height: number;
      upscaled: SuperResScale;
    }>
  ) => Promise<void>;
  onSendBatchToVideo: (
    items: Array<{ imageDataUrl: string; thumbDataUrl: string; caption: string; filterName: string }>
  ) => void;
  onNotify: (msg: string) => void;
}

export default function BatchPresetModal({
  open,
  onClose,
  currentConfig,
  personalPresets,
  onSaveBatchToJournal,
  onSendBatchToVideo,
  onNotify,
}: BatchPresetModalProps) {
  const [items, setItems] = useState<BatchItem[]>(() =>
    SAMPLE_ASSETS.slice(0, 3).map((s) => ({
      id: `init_${s.id}`,
      name: s.title,
      sourceUrl: s.url,
    }))
  );
  const [selectedRecipeKey, setSelectedRecipeKey] = useState<string>("current");
  const [processing, setProcessing] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [savingAll, setSavingAll] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const recipeOptions = useMemo(() => {
    const list: Array<{ key: string; label: string; config: BeautyConfig }> = [
      { key: "current", label: "Công thức đang chỉnh", config: currentConfig },
    ];
    for (const p of personalPresets) {
      list.push({
        key: `personal_${p.id}`,
        label: `Cá nhân: ${p.name}`,
        config: { ...DEFAULT_BEAUTY_CONFIG, ...p.patch, retouchStrokes: [], captionOverlay: "" },
      });
    }
    for (const q of BEAUTY_QUICK_RECIPES) {
      list.push({
        key: `quick_${q.id}`,
        label: q.name,
        config: { ...DEFAULT_BEAUTY_CONFIG, ...q.patch, retouchStrokes: [], captionOverlay: "" },
      });
    }
    return list;
  }, [currentConfig, personalPresets]);

  const activeRecipe =
    recipeOptions.find((r) => r.key === selectedRecipeKey) ?? recipeOptions[0];

  if (!open) return null;

  const handleUploadMultiple = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    Promise.all(
      files.slice(0, 12).map(
        (file) =>
          new Promise<BatchItem | null>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === "string") {
                resolve({
                  id: `up_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  name: file.name.replace(/\.[^/.]+$/, ""),
                  sourceUrl: reader.result,
                });
              } else {
                resolve(null);
              }
            };
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          })
      )
    ).then((loaded) => {
      const valid = loaded.filter((x): x is BatchItem => x !== null);
      if (valid.length > 0) {
        setItems((prev) => [...valid, ...prev].slice(0, 16));
        onNotify(`Đã thêm ${valid.length} ảnh vào danh sách hàng loạt.`);
      }
    });
    e.target.value = "";
  };

  const handleAddAllSamples = () => {
    setItems((prev) => {
      const existingUrls = new Set(prev.map((x) => x.sourceUrl));
      const extras = SAMPLE_ASSETS.filter((s) => !existingUrls.has(s.url)).map((s) => ({
        id: `smp_${s.id}_${Date.now()}`,
        name: s.title,
        sourceUrl: s.url,
      }));
      return [...prev, ...extras];
    });
  };

  const handleRunBatch = async () => {
    if (processing || items.length === 0) return;
    setProcessing(true);
    setProgress({ done: 0, total: items.length });

    let customBackdropImg: HTMLImageElement | null = null;
    if (
      activeRecipe.config.cutout?.enabled &&
      activeRecipe.config.cutout.backdropId === "custom" &&
      activeRecipe.config.cutout.customBackdropUrl
    ) {
      try {
        customBackdropImg = await loadImageElement(activeRecipe.config.cutout.customBackdropUrl);
      } catch {
        customBackdropImg = null;
      }
    }

    const updated: BatchItem[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      try {
        await new Promise((r) => setTimeout(r, 15));
        const img = await loadImageElement(item.sourceUrl);
        const canvas = renderBeautyCanvas(img, activeRecipe.config, {
          mode: "export",
          customBackdropImg,
        });
        const processedUrl = canvasToCompactJpeg(canvas, 1600, 0.92);
        const thumbUrl = canvasToCompactJpeg(canvas, 520, 0.82);
        updated.push({
          ...item,
          processedUrl,
          thumbUrl,
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        updated.push(item);
      }
      setProgress({ done: i + 1, total: items.length });
    }

    setItems(updated);
    setProcessing(false);
    onNotify(`Đã chỉnh xong ${updated.filter((x) => x.processedUrl).length} ảnh theo 1 công thức.`);
  };

  const processedItems = items.filter((i) => i.processedUrl);

  const handleSaveAllJournal = async () => {
    if (savingAll || processedItems.length === 0) return;
    setSavingAll(true);
    try {
      const filterName = getFilterById(activeRecipe.config.filterId).name;
      await onSaveBatchToJournal(
        processedItems.map((item) => ({
          imageDataUrl: item.processedUrl!,
          thumbDataUrl: item.thumbUrl || item.processedUrl!,
          caption: item.name,
          mood: activeRecipe.label,
          filterName,
          width: item.width || 1080,
          height: item.height || 1350,
          upscaled: activeRecipe.config.superResScale,
        }))
      );
      onNotify(`Đã lưu ${processedItems.length} ảnh vào Nhật ký.`);
    } finally {
      setSavingAll(false);
    }
  };

  const handleDownloadItem = async (item: BatchItem) => {
    if (!item.processedUrl) return;
    const res = await fetch(item.processedUrl);
    const blob = await res.blob();
    await shareOrDownloadBlob(blob, `lumasnap-batch-${item.name.slice(0, 20)}.jpg`, item.name);
  };

  const handleDownloadAll = async () => {
    for (let i = 0; i < processedItems.length; i++) {
      await handleDownloadItem(processedItems[i]);
      await new Promise((r) => setTimeout(r, 180));
    }
    onNotify(`Đã tải xuống ${processedItems.length} ảnh nét.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Chỉnh ảnh hàng loạt"
    >
      <div className="w-full sm:max-w-2xl max-h-[88vh] bg-[#111115] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* Drag handle on mobile */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-800/80">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-rose-400" />
            <h2 className="text-sm font-semibold text-white">Chỉnh Hàng Loạt Theo Công Thức</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="min-h-[38px] min-w-[38px] rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
          {/* Step 1: Choose Recipe */}
          <div className="space-y-2">
            <label htmlFor="batch-recipe-select" className="block text-xs font-semibold text-zinc-300">
              1. Chọn công thức áp dụng đồng loạt
            </label>
            <select
              id="batch-recipe-select"
              value={selectedRecipeKey}
              onChange={(e) => setSelectedRecipeKey(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs sm:text-sm text-zinc-100 focus:outline-none focus:border-rose-500"
            >
              {recipeOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Step 2: Photo Queue */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-300">
                2. Danh sách ảnh ({items.length})
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleUploadMultiple}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleAddAllSamples}
                  className="min-h-[34px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 hover:text-white"
                >
                  + Ảnh mẫu
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[34px] px-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs font-medium text-rose-200 flex items-center gap-1.5"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Chọn nhiều ảnh</span>
                </button>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="py-10 text-center rounded-xl border border-dashed border-zinc-800 text-xs text-zinc-500">
                Chưa có ảnh nào. Hãy chọn nhiều ảnh từ máy để chỉnh đồng loạt.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="relative group aspect-[3/4] rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800"
                  >
                    <img
                      src={item.thumbUrl || item.sourceUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-1.5 flex items-center justify-between gap-1">
                      <span className="text-[10px] text-zinc-200 truncate">{item.name}</span>
                      {item.processedUrl && (
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      aria-label="Xóa ảnh khỏi danh sách"
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-black/70 text-zinc-300 hover:text-white flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Progress Indicator */}
          {processing && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-zinc-300">
                <span>Đang xử lý đồng loạt...</span>
                <span className="font-mono-nums">
                  {progress.done}/{progress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-all duration-200"
                  style={{
                    width: `${progress.total > 0 ? (progress.done / progress.total) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="p-3.5 border-t border-zinc-800/80 bg-[#0d0d10] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={processing || items.length === 0}
            onClick={handleRunBatch}
            className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap"
          >
            {processing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Layers className="w-4 h-4" />
            )}
            <span>
              {processing ? `Đang chạy (${progress.done}/${progress.total})` : `Chỉnh ${items.length} Ảnh Ngay`}
            </span>
          </button>

          {processedItems.length > 0 && (
            <div className="flex items-center gap-1.5 w-full sm:w-auto justify-end">
              <button
                type="button"
                disabled={savingAll}
                onClick={handleSaveAllJournal}
                className="min-h-[42px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                {savingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                <span>Lưu Nhật Ký</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const filterName = getFilterById(activeRecipe.config.filterId).name;
                  onSendBatchToVideo(
                    processedItems.map((p) => ({
                      imageDataUrl: p.processedUrl!,
                      thumbDataUrl: p.thumbUrl || p.processedUrl!,
                      caption: p.name,
                      filterName,
                    }))
                  );
                  onClose();
                }}
                className="min-h-[42px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Film className="w-3.5 h-3.5" />
                <span>Video Recap</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadAll}
                className="min-h-[42px] px-3 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải Tất Cả</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
