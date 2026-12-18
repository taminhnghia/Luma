import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkPlus,
  Download,
  Eraser,
  Eye,
  Film,
  ImagePlus,
  Images,
  Layers,
  Loader2,
  Palette,
  Plus,
  Quote,
  RotateCcw,
  Save,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Trash2,
  Undo2,
  UserCheck,
  Wand2,
  X,
} from "lucide-react";
import {
  canvasToCompactJpeg,
  loadImageElement,
  renderBeautyCanvas,
} from "../lib/beautyEngine";
import {
  BACKDROP_PRESETS,
  BEAUTY_QUICK_RECIPES,
  CUTOUT_EFFECT_OPTIONS,
  DEFAULT_BEAUTY_CONFIG,
  DEFAULT_CUTOUT_CONFIG,
  DEFAULT_RESHAPE_CONFIG,
  FILTER_PRESETS,
  LIP_TONE_PRESETS,
  NEUTRAL_BEAUTY_CONFIG,
  SAMPLE_ASSETS,
  getFilterById,
} from "../lib/filters";
import { ensureAiPortraitMask, hasAiPortraitMask } from "../lib/cutoutEngine";
import type { CmsPreset } from "../lib/cmsService";
import {
  deletePersonalPreset,
  loadPersonalPresets,
  savePersonalPreset,
} from "../lib/presetStore";
import { shareOrDownloadBlob } from "../lib/videoExporter";
import type {
  AiAnalyzeResponse,
  BackdropStyleId,
  BeautyConfig,
  CutoutEffectId,
  EditorToolGroup,
  EffectOverlayType,
  FrameStyleType,
  PersonalPreset,
  RelightDirection,
  ReshapePoints,
  RetouchBrushMode,
  SuperResScale,
} from "../types/studio";
import BatchPresetModal from "./BatchPresetModal";

interface PhotoEditorStudioProps {
  sourceImageUrl: string;
  config: BeautyConfig;
  cmsPresets?: CmsPreset[];
  onChangeConfig: (next: BeautyConfig) => void;
  onSelectSourceImage: (url: string, meta?: { caption?: string; mood?: string }) => void;
  onSaveToSetlog: (payload: {
    imageDataUrl: string;
    thumbDataUrl: string;
    caption: string;
    mood: string;
    filterName: string;
    width: number;
    height: number;
    upscaled: SuperResScale;
  }) => Promise<void>;
  onSendBatchToVideo: (
    items: Array<{ imageDataUrl: string; thumbDataUrl: string; caption: string; filterName: string }>
  ) => void;
  onOpenQuoteStudio: () => void;
  onOpenVideoStudio: () => void;
  onNotify: (msg: string) => void;
}

type ReshapePinKey = "eyeLeft" | "eyeRight" | "nose" | "jaw" | "leg";

type BeautyControlId =
  | "recipes"
  | "skinSmooth"
  | "skinBright"
  | "rosyGlow"
  | "blemishSoft"
  | "eyeSharp"
  | "lipTint"
  | "teethWhiten"
  | "portraitBokeh"
  | "relight";

type ReshapeControlId = "vLineJaw" | "noseSlim" | "eyeEnlarge" | "lipPlump" | "legStretch";
type RetouchControlId = "brush" | "superres" | "exposure" | "contrast" | "warmth" | "vibrance";
type FilterControlId = "filters" | "effects" | "frames" | "bloom";

const TOOL_GROUPS: Array<{
  id: EditorToolGroup;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "beauty", label: "Làm Đẹp", icon: Sparkles },
  { id: "reshape", label: "Ngũ Quan", icon: UserCheck },
  { id: "cutout", label: "Tách Nền", icon: Scissors },
  { id: "retouch", label: "Cọ & Nét", icon: Eraser },
  { id: "filters", label: "Màu", icon: Palette },
];

const BEAUTY_CONTROLS: Array<{ id: BeautyControlId; label: string }> = [
  { id: "recipes", label: "1-Chạm" },
  { id: "skinSmooth", label: "Mịn da" },
  { id: "skinBright", label: "Sáng da" },
  { id: "rosyGlow", label: "Má hồng" },
  { id: "blemishSoft", label: "Mờ mụn" },
  { id: "eyeSharp", label: "Nét mắt" },
  { id: "lipTint", label: "Son môi" },
  { id: "teethWhiten", label: "Trắng răng" },
  { id: "portraitBokeh", label: "Xóa phông" },
  { id: "relight", label: "Đèn Studio" },
];

const RESHAPE_CONTROLS: Array<{ id: ReshapeControlId; label: string }> = [
  { id: "vLineJaw", label: "Gọt hàm" },
  { id: "noseSlim", label: "Gọn mũi" },
  { id: "eyeEnlarge", label: "Mắt to" },
  { id: "lipPlump", label: "Môi đầy" },
  { id: "legStretch", label: "Kéo dáng" },
];

const RETOUCH_CONTROLS: Array<{ id: RetouchControlId; label: string }> = [
  { id: "brush", label: "Cọ chấm" },
  { id: "superres", label: "Siêu nét" },
  { id: "exposure", label: "Độ sáng" },
  { id: "contrast", label: "Tương phản" },
  { id: "warmth", label: "Độ ấm" },
  { id: "vibrance", label: "Tươi màu" },
];

const RELIGHT_OPTIONS: Array<{ id: RelightDirection; label: string }> = [
  { id: "none", label: "Tắt" },
  { id: "front", label: "Trước" },
  { id: "left", label: "Trái" },
  { id: "right", label: "Phải" },
  { id: "sunset", label: "Nắng" },
];

const EFFECT_OPTIONS: Array<{ id: EffectOverlayType; label: string }> = [
  { id: "none", label: "Không" },
  { id: "sunleak", label: "Nắng Rò" },
  { id: "bokeh", label: "Bokeh" },
  { id: "sparkle", label: "Lấp Lánh" },
  { id: "filmdate", label: "Ngày Phim" },
  { id: "ccd", label: "CCD" },
];

const FRAME_OPTIONS: Array<{ id: FrameStyleType; label: string }> = [
  { id: "none", label: "Tràn Viền" },
  { id: "locket", label: "Bo Góc" },
  { id: "polaroid", label: "Khung Giấy" },
  { id: "film35", label: "Phim 35" },
  { id: "minimal", label: "Gallery" },
];

function CompactSlider({
  label,
  value,
  min,
  max,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-zinc-200 font-medium">{label}</span>
        <span className="font-mono-nums text-zinc-400">
          {value > 0 && min < 0 ? `+${value}` : value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider"
        aria-label={label}
      />
    </div>
  );
}

export default function PhotoEditorStudio({
  sourceImageUrl,
  config,
  cmsPresets = [],
  onChangeConfig,
  onSelectSourceImage,
  onSaveToSetlog,
  onSendBatchToVideo,
  onOpenQuoteStudio,
  onOpenVideoStudio,
  onNotify,
}: PhotoEditorStudioProps) {
  const [activeGroup, setActiveGroup] = useState<EditorToolGroup>("beauty");
  const [beautyControl, setBeautyControl] = useState<BeautyControlId>("recipes");
  const [reshapeControl, setReshapeControl] = useState<ReshapeControlId>("vLineJaw");
  const [retouchControl, setRetouchControl] = useState<RetouchControlId>("brush");
  const [filterControl, setFilterControl] = useState<FilterControlId>("filters");

  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [customBackdropImg, setCustomBackdropImg] = useState<HTMLImageElement | null>(null);
  const [imgError, setImgError] = useState<string | null>(null);
  const [aiMaskLoading, setAiMaskLoading] = useState<boolean>(false);
  const [aiMaskVersion, setAiMaskVersion] = useState<number>(0);

  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [splitPos, setSplitPos] = useState<number>(50);
  const [holdingOriginal, setHoldingOriginal] = useState<boolean>(false);
  const [showSampleTray, setShowSampleTray] = useState<boolean>(false);

  const [showMeshPins, setShowMeshPins] = useState<boolean>(true);
  const [draggingPin, setDraggingPin] = useState<ReshapePinKey | null>(null);
  const [brushMode, setBrushMode] = useState<RetouchBrushMode>("heal");
  const [brushSize, setBrushSize] = useState<number>(28);
  const [cutoutBrush, setCutoutBrush] = useState<"none" | "keep" | "erase">("none");
  const [lastTapMarker, setLastTapMarker] = useState<{ x: number; y: number } | null>(null);

  const [personalPresets, setPersonalPresets] = useState<PersonalPreset[]>(() =>
    loadPersonalPresets()
  );
  const [savingPresetMode, setSavingPresetMode] = useState<boolean>(false);
  const [presetNameInput, setPresetNameInput] = useState<string>("");
  const [batchModalOpen, setBatchModalOpen] = useState<boolean>(false);

  const [historyStack, setHistoryStack] = useState<BeautyConfig[]>([]);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiNote, setAiNote] = useState<AiAnalyzeResponse | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);
  const [savingSetlog, setSavingSetlog] = useState<boolean>(false);

  const editedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backdropUploadRef = useRef<HTMLInputElement | null>(null);
  const draggingSplitRef = useRef<boolean>(false);
  const settledTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    setImgError(null);
    loadImageElement(sourceImageUrl)
      .then((img) => {
        if (active) setSourceImg(img);
      })
      .catch(() => {
        if (active) setImgError("Không thể tải ảnh. Hãy thử ảnh khác.");
      });
    return () => {
      active = false;
    };
  }, [sourceImageUrl]);

  useEffect(() => {
    let active = true;
    if (!config.cutout?.customBackdropUrl) {
      setCustomBackdropImg(null);
      return;
    }
    loadImageElement(config.cutout.customBackdropUrl)
      .then((img) => {
        if (active) setCustomBackdropImg(img);
      })
      .catch(() => {
        if (active) setCustomBackdropImg(null);
      });
    return () => {
      active = false;
    };
  }, [config.cutout?.customBackdropUrl]);

  // Lazily run MediaPipe neural portrait segmentation whenever user opens Cutout tab or enables cutout
  useEffect(() => {
    if (!sourceImg) return;
    if (activeGroup !== "cutout" && !config.cutout?.enabled) return;
    if (hasAiPortraitMask(sourceImg)) return;

    let active = true;
    setAiMaskLoading(true);
    ensureAiPortraitMask(sourceImg)
      .then((ok) => {
        if (!active) return;
        setAiMaskLoading(false);
        if (ok) setAiMaskVersion((v) => v + 1);
      })
      .catch(() => {
        if (active) setAiMaskLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sourceImg, activeGroup, config.cutout?.enabled]);

  // Two-stage ultra-fast preview rendering:
  // 1) Immediate 480px GPU-cached "fast" pass (<8ms) for silky 60fps mobile slider drag
  // 2) Deferred 720px crisp "preview" pass 140ms after interaction settles
  useEffect(() => {
    if (!sourceImg) return;
    let cancelled = false;

    const drawToStage = (mode: "fast" | "preview") => {
      if (cancelled) return;
      const processed = renderBeautyCanvas(sourceImg, config, {
        mode,
        customBackdropImg,
      });
      const editEl = editedCanvasRef.current;
      if (editEl) {
        if (editEl.width !== processed.width || editEl.height !== processed.height) {
          editEl.width = processed.width;
          editEl.height = processed.height;
        }
        const ctx = editEl.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, editEl.width, editEl.height);
          ctx.drawImage(processed, 0, 0);
        }
      }
    };

    const rafId = requestAnimationFrame(() => {
      drawToStage("fast");
      if (settledTimerRef.current) window.clearTimeout(settledTimerRef.current);
      settledTimerRef.current = window.setTimeout(() => {
        drawToStage("preview");
      }, 140);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (settledTimerRef.current) window.clearTimeout(settledTimerRef.current);
    };
  }, [sourceImg, config, customBackdropImg, aiMaskVersion]);

  // Redraw Original reference canvas ONLY when source image or frameStyle changes (not on every slider drag!)
  useEffect(() => {
    if (!sourceImg) return;
    const origEl = originalCanvasRef.current;
    if (!origEl) return;
    const sW = sourceImg.naturalWidth || sourceImg.width;
    const sH = sourceImg.naturalHeight || sourceImg.height;
    const ratio = Math.min(1, 720 / Math.max(sW, sH));
    origEl.width = Math.max(2, Math.round(sW * ratio));
    origEl.height = Math.max(2, Math.round(sH * ratio));
    const oCtx = origEl.getContext("2d");
    oCtx?.drawImage(sourceImg, 0, 0, origEl.width, origEl.height);
  }, [sourceImg, config.frameStyle]);

  const updateConfig = useCallback(
    (patch: Partial<BeautyConfig>, pushUndo = false) => {
      if (pushUndo) {
        setHistoryStack((prev) => [...prev.slice(-14), config]);
      }
      onChangeConfig({ ...config, ...patch });
    },
    [config, onChangeConfig]
  );

  const updateReshape = useCallback(
    (patch: Partial<BeautyConfig["reshape"]>, pushUndo = false) => {
      updateConfig(
        { reshape: { ...(config.reshape ?? DEFAULT_RESHAPE_CONFIG), ...patch } },
        pushUndo
      );
    },
    [config.reshape, updateConfig]
  );

  const updateReshapePoints = useCallback(
    (patch: Partial<ReshapePoints>) => {
      const cur = config.reshape ?? DEFAULT_RESHAPE_CONFIG;
      updateConfig({ reshape: { ...cur, points: { ...cur.points, ...patch } } });
    },
    [config.reshape, updateConfig]
  );

  const updateCutout = useCallback(
    (patch: Partial<BeautyConfig["cutout"]>, pushUndo = false) => {
      updateConfig(
        { cutout: { ...(config.cutout ?? DEFAULT_CUTOUT_CONFIG), ...patch } },
        pushUndo
      );
    },
    [config.cutout, updateConfig]
  );

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const prev = historyStack[historyStack.length - 1];
    setHistoryStack((s) => s.slice(0, -1));
    onChangeConfig(prev);
  };

  const handleReset = () => {
    setHistoryStack((prev) => [...prev.slice(-14), config]);
    onChangeConfig({
      ...NEUTRAL_BEAUTY_CONFIG,
      reshape: { ...DEFAULT_RESHAPE_CONFIG, points: { ...DEFAULT_RESHAPE_CONFIG.points } },
      cutout: { ...DEFAULT_CUTOUT_CONFIG, refineStrokes: [] },
    });
    setAiNote(null);
    onNotify("Đã đặt lại ảnh gốc.");
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onSelectSourceImage(reader.result);
        setAiNote(null);
        setShowSampleTray(false);
        onNotify("Đã mở ảnh mới.");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleUploadCustomBackdrop = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateCutout({ enabled: true, backdropId: "custom", customBackdropUrl: reader.result }, true);
        onNotify("Đã ghép phông ảnh riêng.");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleAiAutoBeauty = async () => {
    if (!sourceImg || aiLoading) return;
    setAiLoading(true);
    try {
      const compactUrl = canvasToCompactJpeg(sourceImg, 540, 0.8);
      const res = await fetch("/api/ai/beauty-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: compactUrl,
          styleGoal: "làm mịn da tự nhiên, sáng trong và siêu nét",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Không thể phân tích AI.");
      const result = json as AiAnalyzeResponse;
      setHistoryStack((prev) => [...prev.slice(-14), config]);
      onChangeConfig({ ...config, ...result.adjustments });
      setAiNote(result);
      onNotify(`AI: "${result.recipeNameVi}"`);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Lỗi xử lý AI.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportPhoto = async () => {
    if (!sourceImg || exporting) return;
    setExporting(true);
    try {
      const isTransparentPng =
        Boolean(config.cutout?.enabled) && config.cutout.backdropId === "transparent";
      if (config.cutout?.enabled && !hasAiPortraitMask(sourceImg)) {
        await ensureAiPortraitMask(sourceImg);
      }
      await new Promise((r) => setTimeout(r, 30));
      const fullCanvas = renderBeautyCanvas(sourceImg, config, {
        mode: "export",
        customBackdropImg,
      });
      const mime = isTransparentPng ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob>((resolve, reject) => {
        fullCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Không thể tạo tệp ảnh."))),
          mime,
          isTransparentPng ? undefined : 0.96
        );
      });
      const tag = isTransparentPng
        ? "PNG-TrongSuot"
        : config.superResScale > 1
        ? `${config.superResScale}xHD`
        : "HD";
      const ext = isTransparentPng ? "png" : "jpg";
      const filename = `lumasnap-${getFilterById(config.filterId).id}-${tag}.${ext}`;
      const outcome = await shareOrDownloadBlob(blob, filename, "Ảnh chỉnh đẹp từ LumaSnap Studio");
      onNotify(
        isTransparentPng
          ? `Đã lưu ảnh PNG trong suốt (${fullCanvas.width}×${fullCanvas.height}).`
          : outcome === "shared"
          ? `Đã chia sẻ ảnh ${fullCanvas.width}×${fullCanvas.height}.`
          : `Đã lưu ảnh ${fullCanvas.width}×${fullCanvas.height}.`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Lỗi xuất ảnh.");
    } finally {
      setExporting(false);
    }
  };

  const handleSaveMoment = async () => {
    if (!sourceImg || savingSetlog) return;
    setSavingSetlog(true);
    try {
      await new Promise((r) => setTimeout(r, 20));
      const fullCanvas = renderBeautyCanvas(sourceImg, config, {
        mode: "export",
        customBackdropImg,
      });
      const imageDataUrl = canvasToCompactJpeg(fullCanvas, 1600, 0.92);
      const thumbDataUrl = canvasToCompactJpeg(fullCanvas, 560, 0.82);
      await onSaveToSetlog({
        imageDataUrl,
        thumbDataUrl,
        caption: config.captionOverlay.trim() || aiNote?.captionsVi?.[0] || "Khoảnh khắc LumaSnap",
        mood: aiNote?.moodVi || "Tỏa sáng",
        filterName: getFilterById(config.filterId).name,
        width: fullCanvas.width,
        height: fullCanvas.height,
        upscaled: config.superResScale,
      });
      onNotify("Đã lưu vào Nhật ký ảnh.");
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Không thể lưu Nhật ký.");
    } finally {
      setSavingSetlog(false);
    }
  };

  const handleSavePersonalPreset = () => {
    const name = presetNameInput.trim();
    if (!name) {
      onNotify("Nhập tên cho công thức cá nhân.");
      return;
    }
    setPersonalPresets(savePersonalPreset(name, config));
    setPresetNameInput("");
    setSavingPresetMode(false);
    onNotify(`Đã lưu "${name}".`);
  };

  const updateSplitFromClientX = (clientX: number) => {
    const rect = stageContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    setSplitPos(Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100)));
  };

  const updatePinFromPointer = (pin: ReshapePinKey, clientX: number, clientY: number) => {
    const rect = editedCanvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0.08, Math.min(0.92, (clientX - rect.left) / rect.width));
    const ny = Math.max(0.08, Math.min(0.92, (clientY - rect.top) / rect.height));
    const cur = config.reshape?.points ?? DEFAULT_RESHAPE_CONFIG.points;

    if (pin === "eyeLeft") {
      const clampedX = Math.min(nx, cur.eyeRightX - 0.05);
      updateReshapePoints({ eyeLeftX: clampedX, eyeY: ny, faceCenterX: (clampedX + cur.eyeRightX) / 2 });
    } else if (pin === "eyeRight") {
      const clampedX = Math.max(nx, cur.eyeLeftX + 0.05);
      updateReshapePoints({ eyeRightX: clampedX, eyeY: ny, faceCenterX: (cur.eyeLeftX + clampedX) / 2 });
    } else if (pin === "nose") {
      updateReshapePoints({ faceCenterX: nx, noseY: ny });
    } else if (pin === "jaw") {
      updateReshapePoints({ jawY: ny, mouthY: Math.max(cur.noseY + 0.02, ny - 0.03) });
    } else if (pin === "leg") {
      updateReshapePoints({ legStartY: ny });
    }
  };

  const reshapePoints = config.reshape?.points ?? DEFAULT_RESHAPE_CONFIG.points;
  const showInteractiveMesh =
    activeGroup === "reshape" && showMeshPins && !compareMode && !holdingOriginal;

  // Helper to render the single active contextual control cleanly (keeps mobile 100% zero-scroll!)
  const renderBeautyActiveControl = () => {
    if (beautyControl === "recipes") {
      return (
        <div className="space-y-2">
          {savingPresetMode ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={24}
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                placeholder="Tên công thức riêng..."
                className="flex-1 h-9 px-3 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
              />
              <button
                type="button"
                onClick={handleSavePersonalPreset}
                className="h-9 px-3 rounded-lg bg-rose-500 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Lưu</span>
              </button>
              <button
                type="button"
                onClick={() => setSavingPresetMode(false)}
                className="h-9 w-9 rounded-lg bg-zinc-800 text-zinc-300 flex items-center justify-center"
                aria-label="Hủy"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
              <button
                type="button"
                onClick={() => setSavingPresetMode(true)}
                className="h-10 px-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Lưu riêng</span>
              </button>
              {cmsPresets.map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => {
                    updateConfig(
                      {
                        filterId: cp.filterId,
                        filterStrength: 70,
                        skinSmooth: cp.skinSmooth,
                        skinBright: cp.skinBright,
                        rosyGlow: cp.rosyGlow,
                        bloom: cp.bloom,
                      },
                      true
                    );
                    onNotify(`Áp dụng công thức "${cp.name}".`);
                  }}
                  className="h-10 px-3 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${cp.swatchStart}, ${cp.swatchEnd})`,
                    }}
                  />
                  <span>{cp.name}</span>
                </button>
              ))}
              {personalPresets.map((preset) => (
                <div
                  key={preset.id}
                  className="h-10 flex items-center rounded-xl bg-zinc-800/80 pl-2.5 pr-1 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => {
                      updateConfig(preset.patch, true);
                      onNotify(`Áp dụng "${preset.name}".`);
                    }}
                    className="flex items-center gap-1.5 text-xs font-medium text-white whitespace-nowrap"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${preset.swatch[0]}, ${preset.swatch[1]})`,
                      }}
                    />
                    <span>{preset.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPersonalPresets(deletePersonalPreset(preset.id))}
                    aria-label="Xóa công thức"
                    className="w-6 h-6 ml-0.5 text-zinc-500 hover:text-red-400 flex items-center justify-center"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {BEAUTY_QUICK_RECIPES.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => {
                    updateConfig(rec.patch, true);
                    onNotify(`Áp dụng "${rec.name}".`);
                  }}
                  className="h-10 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0 transition-colors"
                >
                  {rec.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => updateConfig(DEFAULT_BEAUTY_CONFIG, true)}
                className="h-10 px-3 rounded-xl bg-zinc-900 text-xs text-zinc-400 hover:text-zinc-200 whitespace-nowrap shrink-0"
              >
                Mặc định
              </button>
            </div>
          )}
        </div>
      );
    }

    if (beautyControl === "lipTint") {
      return (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {LIP_TONE_PRESETS.map((shade) => (
              <button
                key={shade.id}
                type="button"
                onClick={() =>
                  updateConfig({ lipTone: shade.id, lipTint: Math.max(config.lipTint, 42) }, true)
                }
                className={`h-8 px-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  config.lipTone === shade.id
                    ? "bg-zinc-100 text-zinc-950"
                    : "bg-zinc-900 text-zinc-300"
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full shrink-0 border border-black/20"
                  style={{ backgroundColor: shade.hex }}
                />
                <span>{shade.name}</span>
              </button>
            ))}
          </div>
          <CompactSlider
            label="Độ đậm màu son"
            value={config.lipTint}
            min={0}
            max={100}
            onChange={(v) => updateConfig({ lipTint: v })}
          />
        </div>
      );
    }

    if (beautyControl === "relight") {
      return (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {RELIGHT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  updateConfig(
                    {
                      relightMode: opt.id,
                      relightIntensity: opt.id === "none" ? 0 : Math.max(config.relightIntensity, 45),
                    },
                    true
                  )
                }
                className={`h-8 px-3 rounded-full text-xs font-medium whitespace-nowrap shrink-0 ${
                  config.relightMode === opt.id
                    ? "bg-rose-500 text-white"
                    : "bg-zinc-900 text-zinc-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {config.relightMode !== "none" && (
            <CompactSlider
              label="Cường độ đèn Studio"
              value={config.relightIntensity}
              min={0}
              max={100}
              onChange={(v) => updateConfig({ relightIntensity: v })}
            />
          )}
        </div>
      );
    }

    const sliderMap: Record<
      Exclude<BeautyControlId, "recipes" | "lipTint" | "relight">,
      { label: string; value: number; key: keyof BeautyConfig }
    > = {
      skinSmooth: { label: "Làm mịn da tự nhiên", value: config.skinSmooth, key: "skinSmooth" },
      skinBright: { label: "Sáng da trong veo", value: config.skinBright, key: "skinBright" },
      rosyGlow: { label: "Má hồng tự nhiên", value: config.rosyGlow, key: "rosyGlow" },
      blemishSoft: { label: "Làm mờ khuyết điểm", value: config.blemishSoft, key: "blemishSoft" },
      eyeSharp: { label: "Sắc nét ánh mắt", value: config.eyeSharp, key: "eyeSharp" },
      teethWhiten: { label: "Làm trắng răng", value: config.teethWhiten, key: "teethWhiten" },
      portraitBokeh: {
        label: "Xóa phông 85mm (chạm ảnh lấy nét)",
        value: config.portraitBokeh,
        key: "portraitBokeh",
      },
    };
    const item = sliderMap[beautyControl];
    return (
      <CompactSlider
        label={item.label}
        value={item.value}
        min={0}
        max={100}
        onChange={(v) => updateConfig({ [item.key]: v } as Partial<BeautyConfig>)}
      />
    );
  };

  const renderReshapeActiveControl = () => {
    const map: Record<ReshapeControlId, { label: string; value: number }> = {
      vLineJaw: { label: "Gọt hàm V-line", value: config.reshape?.vLineJaw ?? 0 },
      noseSlim: { label: "Thu gọn mũi", value: config.reshape?.noseSlim ?? 0 },
      eyeEnlarge: { label: "Mắt to tròn", value: config.reshape?.eyeEnlarge ?? 0 },
      lipPlump: { label: "Môi đầy đặn", value: config.reshape?.lipPlump ?? 0 },
      legStretch: { label: "Kéo dài dáng & chân", value: config.reshape?.legStretch ?? 0 },
    };
    const active = map[reshapeControl];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span>Kéo chấm hồng/vàng trên ảnh để căn đúng vị trí</span>
          <button
            type="button"
            onClick={() => setShowMeshPins((v) => !v)}
            className="text-rose-400 font-medium whitespace-nowrap"
          >
            {showMeshPins ? "Ẩn điểm" : "Hiện điểm"}
          </button>
        </div>
        <CompactSlider
          label={active.label}
          value={active.value}
          min={0}
          max={100}
          onChange={(v) => updateReshape({ [reshapeControl]: v })}
        />
      </div>
    );
  };

  const renderCutoutActiveControl = () => {
    const activeEffect: CutoutEffectId = config.cutout?.effect ?? "none";
    const cutoutActive =
      Boolean(config.cutout?.enabled) &&
      (config.cutout.backdropId !== "none" || activeEffect !== "none");

    return (
      <div className="space-y-2">
        <input
          ref={backdropUploadRef}
          type="file"
          accept="image/*"
          onChange={handleUploadCustomBackdrop}
          className="hidden"
        />

        {/* 1. Backdrop presets (including True Transparent PNG checkerboard) */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          {BACKDROP_PRESETS.map((bg) => {
            const active =
              (bg.id === "none" && (!config.cutout?.enabled || config.cutout.backdropId === "none")) ||
              (config.cutout?.enabled && config.cutout.backdropId === bg.id);
            const isTransparent = bg.id === "transparent";
            return (
              <button
                key={bg.id}
                type="button"
                onClick={() => {
                  if (bg.id === "none") {
                    updateCutout(
                      {
                        enabled: activeEffect !== "none",
                        backdropId: "none",
                      },
                      true
                    );
                  } else if (bg.id === "custom" && !config.cutout?.customBackdropUrl) {
                    backdropUploadRef.current?.click();
                  } else {
                    updateCutout({ enabled: true, backdropId: bg.id as BackdropStyleId }, true);
                  }
                }}
                className={`flex flex-col items-center gap-1 shrink-0 w-13 transition-opacity ${
                  active ? "opacity-100" : "opacity-75 hover:opacity-100"
                }`}
              >
                <div
                  className={`w-11 h-11 rounded-xl border-2 ${
                    active ? "border-rose-500" : "border-zinc-800"
                  }`}
                  style={
                    isTransparent
                      ? {
                          backgroundColor: "#27272a",
                          backgroundImage:
                            "linear-gradient(45deg, #52525b 25%, transparent 25%), linear-gradient(-45deg, #52525b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #52525b 75%), linear-gradient(-45deg, transparent 75%, #52525b 75%)",
                          backgroundSize: "10px 10px",
                          backgroundPosition: "0 0, 0 5px, 5px -5px, -5px 0",
                        }
                      : {
                          background: `linear-gradient(135deg, ${bg.swatch[0]}, ${bg.swatch[1]})`,
                        }
                  }
                />
                <span
                  className={`text-[10px] truncate w-full text-center ${
                    active ? "text-white font-semibold" : "text-zinc-400"
                  }`}
                >
                  {bg.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* 2. Refine Brush + Threshold Slider */}
        {cutoutActive && (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 shrink-0">
              {([
                { id: "none" as const, label: "Tắt cọ" },
                { id: "keep" as const, label: "+Giữ" },
                { id: "erase" as const, label: "-Xóa" },
              ]).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setCompareMode(false);
                    setCutoutBrush(b.id);
                  }}
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap ${
                    cutoutBrush === b.id ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-300"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <div className="flex-1 min-w-[100px]">
              <input
                type="range"
                min={20}
                max={80}
                value={config.cutout.threshold}
                onChange={(e) => updateCutout({ threshold: Number(e.target.value) })}
                className="studio-slider"
                aria-label="Độ nhạy tách nền"
              />
            </div>
            {aiMaskLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400 shrink-0" />}
          </div>
        )}
      </div>
    );
  };

  const renderRetouchActiveControl = () => {
    if (retouchControl === "brush") {
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {([
                { id: "heal" as RetouchBrushMode, label: "Xóa mụn" },
                { id: "erase" as RetouchBrushMode, label: "Xóa vật" },
                { id: "brighten" as RetouchBrushMode, label: "Sáng mắt" },
              ]).map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    setCompareMode(false);
                    setBrushMode(tool.id);
                  }}
                  className={`h-8 px-2.5 rounded-full text-xs font-medium whitespace-nowrap ${
                    brushMode === tool.id ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-300"
                  }`}
                >
                  {tool.label}
                </button>
              ))}
            </div>
            {(config.retouchStrokes?.length ?? 0) > 0 && (
              <button
                type="button"
                onClick={() =>
                  updateConfig({ retouchStrokes: (config.retouchStrokes ?? []).slice(0, -1) })
                }
                className="text-xs text-zinc-400 hover:text-white whitespace-nowrap"
              >
                Lùi ({config.retouchStrokes.length})
              </button>
            )}
          </div>
          <CompactSlider
            label="Cỡ cọ (chạm trực tiếp lên ảnh)"
            value={brushSize}
            min={10}
            max={65}
            onChange={setBrushSize}
          />
        </div>
      );
    }

    if (retouchControl === "superres") {
      return (
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { scale: 1 as SuperResScale, label: "1× Chuẩn" },
              { scale: 2 as SuperResScale, label: "2× 2K HD" },
              { scale: 4 as SuperResScale, label: "4× Siêu Nét" },
            ]).map((opt) => (
              <button
                key={opt.scale}
                type="button"
                onClick={() => updateConfig({ superResScale: opt.scale }, true)}
                className={`h-9 rounded-xl text-xs font-semibold transition-colors ${
                  config.superResScale === opt.scale
                    ? "bg-rose-500 text-white"
                    : "bg-zinc-900 text-zinc-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <CompactSlider
            label="Độ rõ nét chi tiết"
            value={config.clarity}
            min={0}
            max={100}
            onChange={(v) => updateConfig({ clarity: v })}
          />
        </div>
      );
    }

    const lightMap: Record<
      Exclude<RetouchControlId, "brush" | "superres">,
      { label: string; value: number; key: keyof BeautyConfig }
    > = {
      exposure: { label: "Độ sáng", value: config.exposure, key: "exposure" },
      contrast: { label: "Tương phản", value: config.contrast, key: "contrast" },
      warmth: { label: "Độ ấm màu", value: config.warmth, key: "warmth" },
      vibrance: { label: "Độ tươi màu", value: config.vibrance, key: "vibrance" },
    };
    const item = lightMap[retouchControl];
    return (
      <CompactSlider
        label={item.label}
        value={item.value}
        min={-50}
        max={50}
        onChange={(v) => updateConfig({ [item.key]: v } as Partial<BeautyConfig>)}
      />
    );
  };

  const renderFiltersActiveControl = () => {
    if (filterControl === "filters") {
      return (
        <div className="space-y-2.5">
          {config.filterId !== "original" && (
            <CompactSlider
              label={`Cường độ · ${getFilterById(config.filterId).name}`}
              value={config.filterStrength}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => updateConfig({ filterStrength: v })}
            />
          )}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            {FILTER_PRESETS.map((f) => {
              const active = config.filterId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    updateConfig(
                      {
                        filterId: f.id,
                        filterStrength: f.id === "original" ? 0 : Math.max(config.filterStrength, 65),
                      },
                      true
                    )
                  }
                  className="flex flex-col items-center gap-1 shrink-0 w-13"
                >
                  <div
                    className={`w-11 h-11 rounded-xl border-2 ${
                      active ? "border-rose-500" : "border-zinc-800"
                    }`}
                    style={{ background: `linear-gradient(135deg, ${f.swatch[0]}, ${f.swatch[1]})` }}
                  />
                  <span
                    className={`text-[10px] truncate w-full text-center ${
                      active ? "text-white font-semibold" : "text-zinc-400"
                    }`}
                  >
                    {f.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (filterControl === "effects") {
      return (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
          {EFFECT_OPTIONS.map((fx) => (
            <button
              key={fx.id}
              type="button"
              onClick={() => updateConfig({ effectOverlay: fx.id }, true)}
              className={`h-9 px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 ${
                config.effectOverlay === fx.id
                  ? "bg-rose-500 text-white"
                  : "bg-zinc-900 text-zinc-300"
              }`}
            >
              {fx.label}
            </button>
          ))}
        </div>
      );
    }

    if (filterControl === "frames") {
      return (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
          {FRAME_OPTIONS.map((fr) => (
            <button
              key={fr.id}
              type="button"
              onClick={() => updateConfig({ frameStyle: fr.id }, true)}
              className={`h-9 px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 ${
                config.frameStyle === fr.id ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-300"
              }`}
            >
              {fr.label}
            </button>
          ))}
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        <CompactSlider
          label="Phát sáng da mềm (Bloom)"
          value={config.bloom}
          min={0}
          max={100}
          onChange={(v) => updateConfig({ bloom: v })}
        />
      </div>
    );
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadFile}
        className="hidden"
      />

      {/* Mobile: 100% viewport-locked native app layout (Photo NEVER scrolls out of sight!). Desktop: spacious 2-col studio */}
      <div className="h-[calc(100dvh-104px)] lg:h-auto flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_370px] lg:gap-6 overflow-hidden lg:overflow-visible">
        {/* TOP (Mobile) / LEFT (Desktop): Full-Bleed Photo Stage */}
        <section className="flex-1 min-h-0 flex flex-col bg-[#09090b] lg:rounded-2xl lg:bg-[#111115] lg:border lg:border-zinc-800/80 lg:overflow-hidden relative">
          {/* Sleek Single-Row Top Action Bar */}
          <div className="shrink-0 flex items-center justify-between gap-1.5 px-2.5 lg:px-3.5 py-2 lg:border-b lg:border-zinc-800/70">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 w-9 sm:w-auto sm:px-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
                aria-label="Tải ảnh lên"
                title="Tải ảnh từ máy"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tải ảnh</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSampleTray((v) => !v)}
                className={`h-9 px-2.5 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  showSampleTray ? "bg-zinc-100 text-zinc-950" : "bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                }`}
              >
                <Images className="w-3.5 h-3.5" />
                <span>Mẫu</span>
              </button>

              <button
                type="button"
                onClick={handleAiAutoBeauty}
                disabled={aiLoading || !sourceImg}
                className="h-9 px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-semibold flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                <span>AI Đẹp</span>
              </button>

              <button
                type="button"
                onClick={() => setBatchModalOpen(true)}
                className="h-9 px-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                title="Chỉnh hàng loạt"
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Hàng loạt</span>
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={historyStack.length === 0}
                className="w-9 h-9 rounded-xl text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-30 flex items-center justify-center"
                aria-label="Hoàn tác"
                title="Hoàn tác"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="w-9 h-9 rounded-xl text-zinc-300 hover:text-white hover:bg-zinc-800 flex items-center justify-center"
                aria-label="Đặt lại"
                title="Đặt lại"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCompareMode((v) => !v)}
                className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                  compareMode ? "bg-rose-500 text-white" : "text-zinc-300 hover:bg-zinc-800"
                }`}
                aria-label="So sánh trước sau"
                title="So sánh"
              >
                <SplitSquareHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                onPointerDown={() => setHoldingOriginal(true)}
                onPointerUp={() => setHoldingOriginal(false)}
                onPointerLeave={() => setHoldingOriginal(false)}
                onPointerCancel={() => setHoldingOriginal(false)}
                className="w-9 h-9 rounded-xl text-zinc-300 hover:text-white hover:bg-zinc-800 flex items-center justify-center"
                aria-label="Giữ xem ảnh gốc"
                title="Giữ xem ảnh gốc"
              >
                <Eye className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleSaveMoment}
                disabled={savingSetlog || !sourceImg}
                className="hidden sm:flex w-9 h-9 rounded-xl text-zinc-300 hover:text-white hover:bg-zinc-800 items-center justify-center disabled:opacity-40"
                aria-label="Lưu Nhật Ký"
                title="Lưu Nhật Ký"
              >
                {savingSetlog ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookmarkPlus className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleExportPhoto}
                disabled={exporting || !sourceImg}
                className="h-9 px-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
              >
                {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>Lưu</span>
              </button>
            </div>
          </div>

          {/* Collapsible Sample Drawer (only visible when user taps "Ảnh mẫu" -> zero permanent clutter!) */}
          {showSampleTray && (
            <div className="shrink-0 flex items-center gap-2 px-3 py-2 bg-[#111115] border-y border-zinc-800/80 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-12 h-12 rounded-xl bg-zinc-900 border border-dashed border-zinc-700 text-zinc-300 flex flex-col items-center justify-center gap-0.5 shrink-0"
              >
                <ImagePlus className="w-4 h-4" />
                <span className="text-[9px]">Tải lên</span>
              </button>
              {SAMPLE_ASSETS.map((sample) => {
                const active = sourceImageUrl === sample.url;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      onSelectSourceImage(sample.url, { caption: sample.caption, mood: sample.mood });
                      setAiNote(null);
                      setShowSampleTray(false);
                    }}
                    className={`w-12 h-12 rounded-xl overflow-hidden border-2 shrink-0 ${
                      active ? "border-rose-500" : "border-zinc-800"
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
          )}

          {/* Photo Viewport (auto-fills all available vertical space above dock!) */}
          <div className="flex-1 min-h-0 lg:min-h-[540px] lg:max-h-[66vh] relative flex items-center justify-center px-2.5 py-1.5 lg:p-5 select-none overflow-hidden">
            {imgError ? (
              <div className="text-center space-y-2.5">
                <p className="text-xs text-zinc-400">{imgError}</p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-semibold"
                >
                  Chọn ảnh từ máy
                </button>
              </div>
            ) : (
              <div
                ref={stageContainerRef}
                onPointerDown={(e) => {
                  if (compareMode) {
                    draggingSplitRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateSplitFromClientX(e.clientX);
                    return;
                  }
                  const rect = editedCanvasRef.current?.getBoundingClientRect();
                  if (!rect || rect.width <= 0 || rect.height <= 0) return;
                  const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
                  const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));

                  if (activeGroup === "retouch" && retouchControl === "brush" && brushMode !== "none") {
                    const stroke = {
                      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                      mode: brushMode,
                      x: nx,
                      y: ny,
                      radius: (brushSize / 100) * 0.085,
                      strength: brushMode === "erase" ? 0.94 : 0.85,
                    };
                    setLastTapMarker({ x: nx * 100, y: ny * 100 });
                    setTimeout(() => setLastTapMarker(null), 280);
                    updateConfig({ retouchStrokes: [...(config.retouchStrokes ?? []), stroke] }, true);
                  } else if (
                    activeGroup === "cutout" &&
                    config.cutout?.enabled &&
                    cutoutBrush !== "none"
                  ) {
                    const stroke = {
                      id: `ct_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                      keep: cutoutBrush === "keep",
                      x: nx,
                      y: ny,
                      radius: 0.075,
                    };
                    setLastTapMarker({ x: nx * 100, y: ny * 100 });
                    setTimeout(() => setLastTapMarker(null), 280);
                    updateCutout(
                      { refineStrokes: [...(config.cutout?.refineStrokes ?? []), stroke] },
                      true
                    );
                  } else if (
                    activeGroup === "beauty" &&
                    beautyControl === "portraitBokeh" &&
                    config.portraitBokeh > 0
                  ) {
                    setLastTapMarker({ x: nx * 100, y: ny * 100 });
                    setTimeout(() => setLastTapMarker(null), 320);
                    updateConfig({ bokehFocusX: nx, bokehFocusY: ny });
                  }
                }}
                onPointerMove={(e) => {
                  if (compareMode && draggingSplitRef.current) {
                    updateSplitFromClientX(e.clientX);
                  } else if (draggingPin) {
                    updatePinFromPointer(draggingPin, e.clientX, e.clientY);
                  }
                }}
                onPointerUp={() => {
                  draggingSplitRef.current = false;
                  setDraggingPin(null);
                }}
                className={`relative inline-flex items-center justify-center max-w-full max-h-full overflow-hidden rounded-xl shadow-2xl shadow-black/60 ${
                  compareMode
                    ? "cursor-ew-resize touch-none"
                    : (activeGroup === "retouch" && retouchControl === "brush") ||
                      (activeGroup === "cutout" && cutoutBrush !== "none") ||
                      (activeGroup === "beauty" && beautyControl === "portraitBokeh" && config.portraitBokeh > 0)
                    ? "cursor-crosshair touch-none"
                    : ""
                }`}
              >
                <canvas
                  ref={editedCanvasRef}
                  className="block max-w-full max-h-full w-auto h-auto object-contain"
                  style={{ maxHeight: "100%" }}
                />

                {/* Interactive Multi-Point Reshape Mesh Overlay */}
                {showInteractiveMesh && (
                  <div className="absolute inset-0 pointer-events-none">
                    <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                      <line
                        x1={reshapePoints.eyeLeftX * 100}
                        y1={reshapePoints.eyeY * 100}
                        x2={reshapePoints.eyeRightX * 100}
                        y2={reshapePoints.eyeY * 100}
                        stroke="rgba(244, 63, 94, 0.55)"
                        strokeWidth="0.5"
                        strokeDasharray="1.5 1"
                      />
                      <line
                        x1={reshapePoints.faceCenterX * 100}
                        y1={reshapePoints.eyeY * 100}
                        x2={reshapePoints.faceCenterX * 100}
                        y2={reshapePoints.jawY * 100}
                        stroke="rgba(244, 63, 94, 0.55)"
                        strokeWidth="0.5"
                        strokeDasharray="1.5 1"
                      />
                      <line
                        x1="15"
                        y1={reshapePoints.legStartY * 100}
                        x2="85"
                        y2={reshapePoints.legStartY * 100}
                        stroke="rgba(251, 191, 36, 0.65)"
                        strokeWidth="0.5"
                        strokeDasharray="2 1.5"
                      />
                    </svg>
                    {([
                      { key: "eyeLeft" as ReshapePinKey, x: reshapePoints.eyeLeftX, y: reshapePoints.eyeY, tone: "bg-rose-500" },
                      { key: "eyeRight" as ReshapePinKey, x: reshapePoints.eyeRightX, y: reshapePoints.eyeY, tone: "bg-rose-500" },
                      { key: "nose" as ReshapePinKey, x: reshapePoints.faceCenterX, y: reshapePoints.noseY, tone: "bg-rose-400" },
                      { key: "jaw" as ReshapePinKey, x: reshapePoints.faceCenterX, y: reshapePoints.jawY, tone: "bg-rose-500" },
                      { key: "leg" as ReshapePinKey, x: 0.5, y: reshapePoints.legStartY, tone: "bg-amber-400" },
                    ]).map((pin) => (
                      <button
                        key={pin.key}
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDraggingPin(pin.key);
                          e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                          if (draggingPin !== pin.key) return;
                          e.stopPropagation();
                          updatePinFromPointer(pin.key, e.clientX, e.clientY);
                        }}
                        onPointerUp={(e) => {
                          e.stopPropagation();
                          setDraggingPin(null);
                        }}
                        style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
                        className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
                        aria-label="Kéo điểm mốc"
                      >
                        <span className={`w-3.5 h-3.5 rounded-full ${pin.tone} border-2 border-white shadow`} />
                      </button>
                    ))}
                  </div>
                )}

                {lastTapMarker && (
                  <div
                    className="absolute pointer-events-none w-8 h-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-rose-400 bg-rose-500/20 animate-ping"
                    style={{ left: `${lastTapMarker.x}%`, top: `${lastTapMarker.y}%` }}
                  />
                )}

                <canvas
                  ref={originalCanvasRef}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none transition-opacity duration-150"
                  style={{
                    opacity: holdingOriginal || compareMode ? 1 : 0,
                    clipPath: holdingOriginal
                      ? "inset(0 0 0 0)"
                      : compareMode
                      ? `inset(0 ${100 - splitPos}% 0 0)`
                      : "inset(0 100% 0 0)",
                  }}
                />

                {compareMode && !holdingOriginal && (
                  <div className="absolute top-0 bottom-0 pointer-events-none" style={{ left: `${splitPos}%` }}>
                    <div className="w-0.5 h-full bg-white/95" />
                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-zinc-950/90 border border-white/80 flex items-center justify-center text-white">
                      <SlidersHorizontal className="w-3 h-3" />
                    </div>
                  </div>
                )}

                {holdingOriginal && (
                  <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md bg-zinc-950/80 text-xs font-medium text-zinc-200 pointer-events-none">
                    Ảnh Gốc
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Desktop Footer Quick Shortcuts (hidden on mobile to keep screen ultra-clean!) */}
          <div className="hidden lg:flex items-center justify-between gap-2 px-4 py-3 border-t border-zinc-800/70">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span>{getFilterById(config.filterId).name}</span>
              {config.superResScale > 1 && (
                <>
                  <span>·</span>
                  <span className="text-rose-400 font-mono-nums">{config.superResScale}× Siêu Nét</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveMoment}
                disabled={savingSetlog}
                className="h-9 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Lưu Nhật Ký</span>
              </button>
              <button
                type="button"
                onClick={onOpenQuoteStudio}
                className="h-9 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5"
              >
                <Quote className="w-3.5 h-3.5" />
                <span>Thẻ Quote</span>
              </button>
              <button
                type="button"
                onClick={onOpenVideoStudio}
                className="h-9 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5"
              >
                <Film className="w-3.5 h-3.5" />
                <span>Xuất Video</span>
              </button>
            </div>
          </div>
        </section>

        {/* BOTTOM (Mobile Zero-Scroll Dock) / RIGHT (Desktop Clean Inspector) */}
        <aside className="shrink-0 w-full bg-[#111115] border-t lg:border border-zinc-800/80 lg:rounded-2xl flex flex-col overflow-hidden">
          {/* 1. Active Single Control / Horizontal Swatch Strip */}
          <div className="px-3.5 pt-3 pb-2.5 lg:p-4 lg:flex-1">
            {activeGroup === "beauty" && renderBeautyActiveControl()}
            {activeGroup === "reshape" && renderReshapeActiveControl()}
            {activeGroup === "cutout" && renderCutoutActiveControl()}
            {activeGroup === "retouch" && renderRetouchActiveControl()}
            {activeGroup === "filters" && renderFiltersActiveControl()}
          </div>

          {/* 2. Flat Single-Line Sub-Tool Selector (No nested boxes!) */}
          <div className="px-3 pb-2 flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-zinc-800/50 pt-2">
            {activeGroup === "beauty" &&
              BEAUTY_CONTROLS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setBeautyControl(c.id)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    beautyControl === c.id
                      ? "bg-zinc-100 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {c.label}
                </button>
              ))}

            {activeGroup === "reshape" &&
              RESHAPE_CONTROLS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setReshapeControl(c.id)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    reshapeControl === c.id
                      ? "bg-zinc-100 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {c.label}
                </button>
              ))}

            {activeGroup === "cutout" && (
              <>
                {CUTOUT_EFFECT_OPTIONS.map((fx) => {
                  const active = (config.cutout?.effect ?? "none") === fx.id;
                  return (
                    <button
                      key={fx.id}
                      type="button"
                      onClick={() =>
                        updateCutout(
                          {
                            enabled: fx.id !== "none" || config.cutout?.backdropId !== "none",
                            effect: fx.id,
                          },
                          true
                        )
                      }
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                        active ? "bg-zinc-100 text-zinc-950" : "text-zinc-400 hover:text-zinc-100"
                      }`}
                    >
                      {fx.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => backdropUploadRef.current?.click()}
                  className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-rose-400 whitespace-nowrap shrink-0"
                >
                  + Ảnh nền
                </button>
              </>
            )}

            {activeGroup === "retouch" &&
              RETOUCH_CONTROLS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setRetouchControl(c.id)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    retouchControl === c.id
                      ? "bg-zinc-100 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {c.label}
                </button>
              ))}

            {activeGroup === "filters" &&
              ([
                { id: "filters" as FilterControlId, label: "Bộ lọc màu" },
                { id: "effects" as FilterControlId, label: "Hiệu ứng" },
                { id: "frames" as FilterControlId, label: "Khung ảnh" },
                { id: "bloom" as FilterControlId, label: "Tỏa sáng" },
              ]).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFilterControl(c.id)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    filterControl === c.id
                      ? "bg-zinc-100 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {c.label}
                </button>
              ))}
          </div>

          {/* 3. Minimal 5-Category Bar (clean top indicator line, zero bulky boxes!) */}
          <div className="grid grid-cols-5 border-t border-zinc-800/80 bg-[#0d0d10]">
            {TOOL_GROUPS.map((grp) => {
              const Icon = grp.icon;
              const isActive = activeGroup === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => setActiveGroup(grp.id)}
                  className={`relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    isActive ? "text-rose-400" : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {isActive && (
                    <span className="absolute top-0 inset-x-3 h-[2px] bg-rose-500 rounded-full" />
                  )}
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-[10px] font-medium whitespace-nowrap">{grp.label}</span>
                </button>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Batch Photo Editing Modal */}
      <BatchPresetModal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        currentConfig={config}
        personalPresets={personalPresets}
        onSaveBatchToJournal={async (batchEntries) => {
          for (const entry of batchEntries) {
            await onSaveToSetlog(entry);
          }
        }}
        onSendBatchToVideo={onSendBatchToVideo}
        onNotify={onNotify}
      />
    </>
  );
}
