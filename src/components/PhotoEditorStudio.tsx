import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  BookOpen,
  BookmarkPlus,
  Brush,
  CalendarDays,
  CloudSun,
  Crop,
  Download,
  Eraser,
  Eye,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Heart,
  IdCard,
  ImagePlus,
  Images,
  LayoutGrid,
  LayoutPanelTop,
  Layers,
  Loader2,
  Maximize2,
  Palette,
  Plus,
  Quote,
  RotateCcw,
  Save,
  ScanFace,
  ScanLine,
  Scissors,
  SlidersHorizontal,
  Smile,
  Sparkles,
  SplitSquareHorizontal,
  Trash2,
  Undo2,
  UserCheck,
  Users,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  canvasToCompactJpeg,
  loadImageElement,
  renderBeautyCanvas,
} from "../lib/beautyEngine";
import {
  ART_STYLE_PRESETS,
  BACKDROP_PRESETS,
  BEAUTY_QUICK_RECIPES,
  CROP_ASPECT_OPTIONS,
  CUTOUT_EFFECT_OPTIONS,
  DEFAULT_BEAUTY_CONFIG,
  DEFAULT_CROP_CONFIG,
  DEFAULT_CUTOUT_CONFIG,
  DEFAULT_MAKEUP_CONFIG,
  DEFAULT_RESHAPE_CONFIG,
  DEFAULT_TONE_CURVE_CONFIG,
  DEFAULT_WATERMARK_CONFIG,
  EYESHADOW_PRESETS,
  EYE_LENS_PRESETS,
  FILTER_PRESETS,
  HAIR_TONE_PRESETS,
  HSL_BAND_META,
  LIP_TONE_PRESETS,
  NEUTRAL_BEAUTY_CONFIG,
  SAMPLE_ASSETS,
  SKY_PRESETS,
  STICKER_PACKS,
  WATERMARK_STYLE_OPTIONS,
  createDefaultHslConfig,
  getFilterById,
} from "../lib/filters";
import {
  ensureAiHairMask,
  ensureAiPortraitMask,
  hasAiHairMask,
  hasAiPortraitMask,
} from "../lib/cutoutEngine";
import { detectAiFaceLandmarks } from "../lib/faceMeshEngine";
import {
  buildToneCurveLut,
  computeRgbHistogram,
  type HistogramData,
} from "../lib/proStudioEngine";
import type { CmsPreset } from "../lib/cmsService";
import {
  deletePersonalPreset,
  loadPersonalPresets,
  savePersonalPreset,
} from "../lib/presetStore";
import { shareOrDownloadBlob } from "../lib/videoExporter";
import type {
  AiAnalyzeResponse,
  AiStylistResponse,
  ArtStyleId,
  BackdropStyleId,
  BeautyConfig,
  CropAspectId,
  CropTransformConfig,
  CutoutEffectId,
  DoodleBrushType,
  DoodleStroke,
  EditorToolGroup,
  EffectOverlayType,
  FrameStyleType,
  HslBandId,
  MakeupConfig,
  PersonalPreset,
  RelightDirection,
  ReshapePoints,
  RetouchBrushMode,
  SkyPresetId,
  StickerItem,
  StickerTextStyle,
  SuperResScale,
  ToneCurveConfig,
  WatermarkConfig,
} from "../types/studio";
import BatchPresetModal from "./BatchPresetModal";
import type { QuickToolAction } from "./ToolHubModal";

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
  requestedGroup?: { group: EditorToolGroup; control?: string; nonce: number } | null;
  onOpenToolHub?: () => void;
  onOpenCommunityPresets?: () => void;
  onQuickTool?: (action: QuickToolAction) => void;
  onOpenQuoteStudio: () => void;
  onOpenVideoStudio: () => void;
  onNotify: (msg: string) => void;
}

type ReshapePinKey = "eyeLeft" | "eyeRight" | "nose" | "jaw" | "leg";

type BeautyControlId =
  | "recipes"
  | "makeup"
  | "skinFix"
  | "hair"
  | "skinSmooth"
  | "skinBright"
  | "rosyGlow"
  | "contour"
  | "blemishSoft"
  | "eyeSharp"
  | "lipTint"
  | "teethWhiten"
  | "portraitBokeh"
  | "relight";

type ReshapeControlId =
  | "vLineJaw"
  | "noseSlim"
  | "eyeEnlarge"
  | "lipPlump"
  | "waistSlim"
  | "shoulderSlim"
  | "legStretch";
type RetouchControlId =
  | "brush"
  | "crop"
  | "watermark"
  | "stickers"
  | "doodle"
  | "superres"
  | "exposure"
  | "contrast"
  | "warmth"
  | "vibrance";
type FilterControlId = "filters" | "hslCurve" | "artStyle" | "sky" | "effects" | "frames" | "bloom";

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
  { id: "makeup", label: "Trang điểm" },
  { id: "skinFix", label: "Quầng & Nếp" },
  { id: "hair", label: "Tóc AI" },
  { id: "skinSmooth", label: "Mịn da" },
  { id: "skinBright", label: "Sáng da" },
  { id: "rosyGlow", label: "Má hồng" },
  { id: "contour", label: "Tạo khối" },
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
  { id: "waistSlim", label: "Thon eo" },
  { id: "shoulderSlim", label: "Thon vai" },
  { id: "legStretch", label: "Kéo dáng" },
];

const RETOUCH_CONTROLS: Array<{ id: RetouchControlId; label: string }> = [
  { id: "brush", label: "Cọ chấm" },
  { id: "crop", label: "Cắt & Xoay" },
  { id: "watermark", label: "Chữ ký EXIF" },
  { id: "stickers", label: "Sticker & Chữ" },
  { id: "doodle", label: "Vẽ Neon" },
  { id: "superres", label: "Siêu nét" },
  { id: "exposure", label: "Độ sáng" },
  { id: "contrast", label: "Tương phản" },
  { id: "warmth", label: "Độ ấm" },
  { id: "vibrance", label: "Tươi màu" },
];

const DOODLE_COLORS = ["#f43f5e", "#facc15", "#38bdf8", "#a78bfa", "#34d399", "#ffffff"];

const MAKEUP_LOOK_PRESETS: Array<{ name: string; makeup: Partial<MakeupConfig>; lipTint?: number }> = [
  {
    name: "Trong Veo",
    makeup: { eyeliner: 24, lashes: 28, eyebrow: 22, eyeshadow: 26, eyeshadowTone: "champagne", eyeLens: "hazel", lensOpacity: 40, catchlight: 48 },
    lipTint: 32,
  },
  {
    name: "Đào Ngọt",
    makeup: { eyeliner: 36, lashes: 44, eyebrow: 28, eyeshadow: 48, eyeshadowTone: "peach_shimmer", eyeLens: "amber_gold", lensOpacity: 48, catchlight: 64 },
    lipTint: 48,
  },
  {
    name: "Hàn Quốc",
    makeup: { eyeliner: 42, lashes: 52, eyebrow: 34, eyeshadow: 42, eyeshadowTone: "rose_bronze", eyeLens: "gray_mist", lensOpacity: 52, catchlight: 72 },
    lipTint: 54,
  },
  {
    name: "Đêm Tiệc",
    makeup: { eyeliner: 68, lashes: 72, eyebrow: 44, eyeshadow: 66, eyeshadowTone: "smoky_cocoa", eyeLens: "ocean", lensOpacity: 58, catchlight: 82 },
    lipTint: 66,
  },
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
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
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
  requestedGroup,
  onOpenToolHub,
  onOpenCommunityPresets,
  onQuickTool,
  onOpenQuoteStudio,
  onOpenVideoStudio,
  onNotify,
}: PhotoEditorStudioProps) {
  const [activeGroup, setActiveGroup] = useState<EditorToolGroup>("beauty");
  const [beautyControl, setBeautyControl] = useState<BeautyControlId>("recipes");
  const [reshapeControl, setReshapeControl] = useState<ReshapeControlId>("vLineJaw");
  const [retouchControl, setRetouchControl] = useState<RetouchControlId>("brush");
  const [filterControl, setFilterControl] = useState<FilterControlId>("filters");

  useEffect(() => {
    if (!requestedGroup) return;
    setActiveGroup(requestedGroup.group);
    if (requestedGroup.group === "retouch" && requestedGroup.control === "superres") {
      setRetouchControl("superres");
    } else if (requestedGroup.group === "retouch" && requestedGroup.control === "crop") {
      setRetouchControl("crop");
    } else if (requestedGroup.group === "retouch" && requestedGroup.control === "watermark") {
      setRetouchControl("watermark");
    } else if (requestedGroup.group === "retouch" && requestedGroup.control === "stickers") {
      setRetouchControl("stickers");
    } else if (requestedGroup.group === "retouch" && requestedGroup.control === "doodle") {
      setRetouchControl("doodle");
    } else if (requestedGroup.group === "beauty" && requestedGroup.control === "hair") {
      setBeautyControl("hair");
    } else if (requestedGroup.group === "beauty" && requestedGroup.control === "makeup") {
      setBeautyControl("makeup");
    } else if (requestedGroup.group === "beauty" && requestedGroup.control === "skinFix") {
      setBeautyControl("skinFix");
    } else if (requestedGroup.group === "beauty" && requestedGroup.control === "recipes") {
      setBeautyControl("recipes");
    } else if (requestedGroup.group === "filters" && requestedGroup.control === "sky") {
      setFilterControl("sky");
    } else if (requestedGroup.group === "filters" && requestedGroup.control === "hslCurve") {
      setFilterControl("hslCurve");
    } else if (requestedGroup.group === "filters" && requestedGroup.control === "artStyle") {
      setFilterControl("artStyle");
    }
  }, [requestedGroup]);

  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [customBackdropImg, setCustomBackdropImg] = useState<HTMLImageElement | null>(null);
  const [imgError, setImgError] = useState<string | null>(null);
  const [aiMaskLoading, setAiMaskLoading] = useState<boolean>(false);
  const [aiMaskVersion, setAiMaskVersion] = useState<number>(0);
  const [stylistLoading, setStylistLoading] = useState<boolean>(false);
  const [stylistResult, setStylistResult] = useState<AiStylistResponse | null>(null);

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

  // Stickers, Artistic Text & Neon/Glitter/Heart Doodle Brushes state
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const [draggingStickerId, setDraggingStickerId] = useState<string | null>(null);
  const [customTextInput, setCustomTextInput] = useState<string>("");
  const [customTextStyle, setCustomTextStyle] = useState<StickerTextStyle>("neon");
  const [customTextColor, setCustomTextColor] = useState<string>("#f43f5e");
  const [doodleBrush, setDoodleBrush] = useState<DoodleBrushType>("neon");
  const [doodleColor, setDoodleColor] = useState<string>("#f43f5e");
  const [doodleSize, setDoodleSize] = useState<number>(5);
  const activeDoodleRef = useRef<DoodleStroke | null>(null);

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

  // 468-Point Face Mesh Auto-Snap, HSL Band, Live Histogram, 400% Zoom & Pan
  const [faceMeshDetecting, setFaceMeshDetecting] = useState<boolean>(false);
  const [faceMeshMatched, setFaceMeshMatched] = useState<boolean>(false);
  const [activeHslBand, setActiveHslBand] = useState<HslBandId>("orange");
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const panStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const configRef = useRef<BeautyConfig>(config);
  configRef.current = config;

  const editedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backdropUploadRef = useRef<HTMLInputElement | null>(null);
  const draggingSplitRef = useRef<boolean>(false);
  const settledTimerRef = useRef<number | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [canvasDims, setCanvasDims] = useState<{ w: number; h: number }>({ w: 3, h: 4 });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const pad = window.innerWidth >= 1024 ? 32 : 12;
      setViewportSize({
        w: Math.max(80, Math.floor(rect.width - pad)),
        h: Math.max(80, Math.floor(rect.height - pad)),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    setImgError(null);
    setFaceMeshMatched(false);
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    loadImageElement(sourceImageUrl)
      .then((img) => {
        if (!active) return;
        setSourceImg(img);
        // Automatically run free 468-point MediaPipe FaceLandmarker in background so Makeup & Reshape snap cleanly!
        setFaceMeshDetecting(true);
        detectAiFaceLandmarks(img)
          .then((res) => {
            if (!active) return;
            setFaceMeshDetecting(false);
            if (res?.points) {
              setFaceMeshMatched(true);
              const cur = configRef.current;
              onChangeConfig({
                ...cur,
                reshape: {
                  ...(cur.reshape ?? DEFAULT_RESHAPE_CONFIG),
                  points: res.points,
                },
              });
            }
          })
          .catch(() => {
            if (active) setFaceMeshDetecting(false);
          });
      })
      .catch(() => {
        if (active) setImgError("Không thể tải ảnh. Hãy thử ảnh khác.");
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Lazily run MediaPipe neural portrait segmentation whenever user opens Cutout, Background-Safe Reshape, or Sky Studio
  useEffect(() => {
    if (!sourceImg) return;
    const needsPortraitMask =
      activeGroup === "cutout" ||
      Boolean(config.cutout?.enabled) ||
      (activeGroup === "reshape" && Boolean(config.reshape?.bgProtect)) ||
      (activeGroup === "filters" && filterControl === "sky") ||
      (config.skyPreset && config.skyPreset !== "none");
    if (!needsPortraitMask) return;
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
  }, [sourceImg, activeGroup, filterControl, config.cutout?.enabled, config.reshape?.bgProtect, config.skyPreset]);

  // Lazily run MediaPipe neural hair segmentation (100% free client-side) when Hair Salon is used
  useEffect(() => {
    if (!sourceImg) return;
    const needsHair =
      (activeGroup === "beauty" && beautyControl === "hair") ||
      (config.hairTone && config.hairTone !== "natural" && config.hairColorStrength > 0) ||
      config.hairShine > 0;
    if (!needsHair || hasAiHairMask(sourceImg)) return;

    let active = true;
    ensureAiHairMask(sourceImg)
      .then((ok) => {
        if (active && ok) setAiMaskVersion((v) => v + 1);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sourceImg, activeGroup, beautyControl, config.hairTone, config.hairColorStrength, config.hairShine]);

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
        setCanvasDims((prev) =>
          prev.w === processed.width && prev.h === processed.height
            ? prev
            : { w: processed.width, h: processed.height }
        );
        const ctx = editEl.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, editEl.width, editEl.height);
          ctx.drawImage(processed, 0, 0);
        }
        if (mode === "preview" && activeGroup === "filters" && filterControl === "hslCurve") {
          setHistogram(computeRgbHistogram(processed, 48));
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
  }, [sourceImg, config, customBackdropImg, aiMaskVersion, activeGroup, filterControl]);

  // Refresh histogram immediately when switching into HSL & Curve panel
  useEffect(() => {
    if (activeGroup === "filters" && filterControl === "hslCurve" && editedCanvasRef.current) {
      setHistogram(computeRgbHistogram(editedCanvasRef.current, 48));
    }
  }, [activeGroup, filterControl]);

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

  const handleUndo = useCallback(() => {
    if (historyStack.length === 0) return;
    const prev = historyStack[historyStack.length - 1];
    setHistoryStack((s) => s.slice(0, -1));
    onChangeConfig(prev);
  }, [historyStack, onChangeConfig]);

  const handleReset = () => {
    setHistoryStack((prev) => [...prev.slice(-14), config]);
    onChangeConfig({
      ...NEUTRAL_BEAUTY_CONFIG,
      hsl: createDefaultHslConfig(),
      toneCurve: { ...DEFAULT_TONE_CURVE_CONFIG },
      crop: { ...DEFAULT_CROP_CONFIG },
      watermark: { ...DEFAULT_WATERMARK_CONFIG },
      reshape: { ...DEFAULT_RESHAPE_CONFIG, points: { ...DEFAULT_RESHAPE_CONFIG.points } },
      cutout: { ...DEFAULT_CUTOUT_CONFIG, refineStrokes: [] },
    });
    setAiNote(null);
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    onNotify("Đã đặt lại ảnh gốc.");
  };

  const handleAutoSnapFaceMesh = async () => {
    if (!sourceImg || faceMeshDetecting) return;
    setFaceMeshDetecting(true);
    try {
      const res = await detectAiFaceLandmarks(sourceImg);
      if (res?.points) {
        setFaceMeshMatched(true);
        updateReshape({ points: res.points }, true);
        onNotify("Đã khớp khuôn mặt 468 điểm tự động!");
      } else {
        onNotify("Không tìm thấy khuôn mặt rõ nét để định vị 468 điểm.");
      }
    } catch {
      onNotify("Không thể chạy định vị khuôn mặt 468 điểm.");
    } finally {
      setFaceMeshDetecting(false);
    }
  };

  const adjustZoom = useCallback((delta: number) => {
    setZoomLevel((prev) => {
      const next = Math.max(1, Math.min(4, Math.round((prev + delta) * 2) / 2));
      if (next <= 1) setPanOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const resetZoom = useCallback(() => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
  }, []);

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

  const handleAiStylist = async () => {
    if (!sourceImg || stylistLoading) return;
    setStylistLoading(true);
    try {
      await ensureAiHairMask(sourceImg).catch(() => false);
      const compactUrl = canvasToCompactJpeg(sourceImg, 540, 0.8);
      const res = await fetch("/api/ai/stylist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: compactUrl }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Không thể kết nối AI Stylist.");
      const data = json as AiStylistResponse;
      setHistoryStack((prev) => [...prev.slice(-14), config]);
      onChangeConfig({ ...config, ...data.adjustments });
      setStylistResult(data);
      setAiMaskVersion((v) => v + 1);
      onNotify(`AI Stylist: Dáng mặt ${data.faceShapeVi} · Đã áp màu tóc & makeup!`);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Lỗi AI Stylist.");
    } finally {
      setStylistLoading(false);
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
      if (
        ((config.hairTone && config.hairTone !== "natural" && config.hairColorStrength > 0) ||
          config.hairShine > 0) &&
        !hasAiHairMask(sourceImg)
      ) {
        await ensureAiHairMask(sourceImg);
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

  // Pro Desktop Keyboard Shortcuts: Ctrl/Cmd+Z Undo, Ctrl/Cmd+S Export HD, Hold Space Compare Original, +/-/0 Zoom
  const exportFnRef = useRef(handleExportPhoto);
  exportFnRef.current = handleExportPhoto;
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void exportFnRef.current();
      } else if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        setHoldingOriginal(true);
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        adjustZoom(0.5);
      } else if (e.key === "-") {
        e.preventDefault();
        adjustZoom(-0.5);
      } else if (e.key === "0") {
        e.preventDefault();
        resetZoom();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setHoldingOriginal(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [handleUndo, adjustZoom, resetZoom]);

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
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar landscape:max-lg:flex-wrap landscape:max-lg:overflow-x-visible lg:flex-wrap lg:overflow-x-visible">
              <button
                type="button"
                onClick={() => setSavingPresetMode(true)}
                className="h-8 px-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Lưu riêng</span>
              </button>
              {onOpenCommunityPresets && (
                <button
                  type="button"
                  onClick={onOpenCommunityPresets}
                  className="h-8 px-2.5 rounded-lg bg-gradient-to-r from-rose-500/20 to-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 hover:brightness-110 transition"
                >
                  <Users className="w-3 h-3 text-amber-300" />
                  <span>Cộng đồng</span>
                </button>
              )}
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
                  className="h-8 px-2.5 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-[11px] font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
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
                  className="h-8 flex items-center rounded-lg bg-zinc-800/80 pl-2 pr-0.5 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => {
                      updateConfig(preset.patch, true);
                      onNotify(`Áp dụng "${preset.name}".`);
                    }}
                    className="flex items-center gap-1.5 text-[11px] font-medium text-white whitespace-nowrap"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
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
                    className="w-5 h-5 ml-0.5 text-zinc-500 hover:text-red-400 flex items-center justify-center"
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
                  className="h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-[11px] font-medium text-zinc-200 whitespace-nowrap shrink-0 transition-colors"
                >
                  {rec.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => updateConfig(DEFAULT_BEAUTY_CONFIG, true)}
                className="h-8 px-2.5 rounded-lg bg-zinc-900 text-[11px] text-zinc-400 hover:text-zinc-200 whitespace-nowrap shrink-0"
              >
                Mặc định
              </button>
            </div>
          )}
        </div>
      );
    }

    if (beautyControl === "makeup") {
      const mk: MakeupConfig = { ...DEFAULT_MAKEUP_CONFIG, ...(config.makeup ?? {}) };
      const updateMakeup = (patch: Partial<MakeupConfig>, push = false) => {
        updateConfig({ makeup: { ...mk, ...patch } }, push);
      };
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-300">Layout Trang Điểm 1-Chạm</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAutoSnapFaceMesh}
                disabled={faceMeshDetecting || !sourceImg}
                className="h-6 px-2 rounded-md bg-rose-500/15 border border-rose-500/35 text-[10px] font-semibold text-rose-200 flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
              >
                {faceMeshDetecting ? <Loader2 className="w-3 h-3 animate-spin" /> : <ScanFace className="w-3 h-3" />}
                <span>{faceMeshMatched ? "Đã khớp 468đ" : "AI Khớp 468đ"}</span>
              </button>
              <button
                type="button"
                onClick={() => updateConfig({ makeup: { ...DEFAULT_MAKEUP_CONFIG } }, true)}
                className="text-[11px] text-zinc-400 hover:text-rose-400 whitespace-nowrap"
              >
                Tắt hết
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar landscape:max-lg:flex-wrap lg:flex-wrap">
            {MAKEUP_LOOK_PRESETS.map((look) => (
              <button
                key={look.name}
                type="button"
                onClick={() => {
                  updateConfig(
                    {
                      makeup: { ...mk, ...look.makeup },
                      lipTint: look.lipTint ?? config.lipTint,
                    },
                    true
                  );
                  onNotify(`Đã áp trang điểm "${look.name}".`);
                }}
                className="h-7 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-medium text-zinc-200 whitespace-nowrap shrink-0"
              >
                {look.name}
              </button>
            ))}
          </div>

          {/* Contact Lens Selector */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400 block">Lens màu mắt</span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar landscape:max-lg:flex-wrap lg:flex-wrap">
              {EYE_LENS_PRESETS.map((lens) => (
                <button
                  key={lens.id}
                  type="button"
                  onClick={() =>
                    updateMakeup(
                      { eyeLens: lens.id, lensOpacity: lens.id === "none" ? 0 : Math.max(mk.lensOpacity || 0, 56) },
                      true
                    )
                  }
                  className={`h-7 px-2 rounded-full flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                    mk.eyeLens === lens.id ? "bg-zinc-100 text-zinc-950" : "bg-zinc-900 text-zinc-300"
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                    style={{ background: `radial-gradient(circle, ${lens.hex}, ${lens.ringHex})` }}
                  />
                  <span>{lens.name}</span>
                </button>
              ))}
            </div>
            {mk.eyeLens !== "none" && (
              <CompactSlider
                label="Độ rõ Lens màu mắt"
                value={mk.lensOpacity}
                min={0}
                max={100}
                onChange={(v) => updateMakeup({ lensOpacity: v })}
              />
            )}
          </div>

          {/* Eyeshadow Tones */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400 block">Phấn mắt</span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar landscape:max-lg:flex-wrap lg:flex-wrap">
              {EYESHADOW_PRESETS.map((sh) => (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() =>
                    updateMakeup(
                      { eyeshadowTone: sh.id, eyeshadow: sh.id === "none" ? 0 : Math.max(mk.eyeshadow || 0, 48) },
                      true
                    )
                  }
                  className={`h-7 px-2 rounded-full flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                    mk.eyeshadowTone === sh.id && mk.eyeshadow > 0
                      ? "bg-zinc-100 text-zinc-950"
                      : "bg-zinc-900 text-zinc-300"
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ background: `linear-gradient(135deg, ${sh.hex}, ${sh.shimmerHex})` }}
                  />
                  <span>{sh.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <CompactSlider label="Phấn mắt & Nhũ" value={mk.eyeshadow} min={0} max={100} onChange={(v) => updateMakeup({ eyeshadow: v })} />
            <CompactSlider label="Kẻ mắt (Eyeliner)" value={mk.eyeliner} min={0} max={100} onChange={(v) => updateMakeup({ eyeliner: v })} />
            <CompactSlider label="Chuốt mi cong" value={mk.lashes} min={0} max={100} onChange={(v) => updateMakeup({ lashes: v })} />
            <CompactSlider label="Kẻ chân mày" value={mk.eyebrow} min={0} max={100} onChange={(v) => updateMakeup({ eyebrow: v })} />
            <CompactSlider label="Đốm sáng mắt (Catchlight)" value={mk.catchlight} min={0} max={100} onChange={(v) => updateMakeup({ catchlight: v })} />
          </div>
          <div className="text-[10px] text-zinc-500">
            Mẹo: Nếu lệch vị trí mắt, qua tab Ngũ Quan kéo 2 chấm mắt để khớp tuyệt đối.
          </div>
        </div>
      );
    }

    if (beautyControl === "skinFix") {
      return (
        <div className="space-y-2.5">
          <CompactSlider
            label="Xóa quầng thâm & bọng mắt"
            value={config.darkCircleRemove || 0}
            min={0}
            max={100}
            onChange={(v) => updateConfig({ darkCircleRemove: v })}
          />
          <CompactSlider
            label="Mờ nếp nhăn & rãnh cười"
            value={config.wrinkleSmooth || 0}
            min={0}
            max={100}
            onChange={(v) => updateConfig({ wrinkleSmooth: v })}
          />
          <CompactSlider
            label="Cân bằng đều màu da cục bộ"
            value={config.evenSkinTone || 0}
            min={0}
            max={100}
            onChange={(v) => updateConfig({ evenSkinTone: v })}
          />
        </div>
      );
    }

    if (beautyControl === "hair") {
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-300">Nhuộm màu tóc AI</span>
            <button
              type="button"
              onClick={handleAiStylist}
              disabled={stylistLoading || !sourceImg}
              className="h-7 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-[11px] font-semibold text-rose-200 flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
            >
              {stylistLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />}
              <span>{stylistLoading ? "Đang tư vấn..." : "AI Tư Vấn Tóc & Gu"}</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar landscape:max-lg:flex-wrap lg:flex-wrap">
            {HAIR_TONE_PRESETS.map((tone) => {
              const active = (config.hairTone ?? "natural") === tone.id;
              return (
                <button
                  key={tone.id}
                  type="button"
                  onClick={() =>
                    updateConfig(
                      {
                        hairTone: tone.id,
                        hairColorStrength:
                          tone.id === "natural" ? 0 : Math.max(config.hairColorStrength || 0, 56),
                      },
                      true
                    )
                  }
                  className={`h-8 px-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active ? "bg-zinc-100 text-zinc-950" : "bg-zinc-900 text-zinc-300"
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-white/20"
                    style={{ backgroundColor: tone.hex }}
                  />
                  <span>{tone.name}</span>
                </button>
              );
            })}
          </div>
          {(config.hairTone ?? "natural") !== "natural" && (
            <CompactSlider
              label="Độ lên màu tóc"
              value={config.hairColorStrength || 0}
              min={0}
              max={100}
              onChange={(v) => updateConfig({ hairColorStrength: v })}
            />
          )}
          <CompactSlider
            label="Độ bóng & bồng bềnh tóc"
            value={config.hairShine || 0}
            min={0}
            max={100}
            onChange={(v) => updateConfig({ hairShine: v })}
          />
          {stylistResult && (
            <div className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-1 text-[11px]">
              <div className="font-semibold text-rose-300">
                {stylistResult.faceShapeVi} · {stylistResult.undertoneVi}
              </div>
              <p className="text-zinc-300 leading-snug">{stylistResult.hairAdviceVi}</p>
              <p className="text-zinc-400 leading-snug">{stylistResult.outfitAdviceVi}</p>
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
      Exclude<BeautyControlId, "recipes" | "makeup" | "skinFix" | "hair" | "lipTint" | "relight">,
      { label: string; value: number; key: keyof BeautyConfig }
    > = {
      skinSmooth: { label: "Làm mịn da tự nhiên", value: config.skinSmooth, key: "skinSmooth" },
      skinBright: { label: "Sáng da trong veo", value: config.skinBright, key: "skinBright" },
      rosyGlow: { label: "Má hồng tự nhiên", value: config.rosyGlow, key: "rosyGlow" },
      contour: { label: "Tạo khối sống mũi & gò má 3D", value: config.contour || 0, key: "contour" },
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
      waistSlim: { label: "Thon eo chữ S", value: config.reshape?.waistSlim ?? 0 },
      shoulderSlim: { label: "Thon vai góc nghiêng", value: config.reshape?.shoulderSlim ?? 0 },
      legStretch: { label: "Kéo dài dáng & chân", value: config.reshape?.legStretch ?? 0 },
    };
    const active = map[reshapeControl];
    const bgProtected = config.reshape?.bgProtect ?? true;
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateReshape({ bgProtect: !bgProtected }, true)}
              className={`h-7 px-2 rounded-lg font-medium flex items-center gap-1 transition-colors ${
                bgProtected
                  ? "bg-emerald-500/15 border border-emerald-500/50 text-emerald-300"
                  : "bg-zinc-900 border border-zinc-800 text-zinc-400"
              }`}
            >
              <span>{bgProtected ? "Khóa nền AI: Bật" : "Khóa nền AI: Tắt"}</span>
              {aiMaskLoading && <Loader2 className="w-3 h-3 animate-spin" />}
            </button>
            <button
              type="button"
              onClick={handleAutoSnapFaceMesh}
              disabled={faceMeshDetecting || !sourceImg}
              className="h-7 px-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 font-medium flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
            >
              {faceMeshDetecting ? <Loader2 className="w-3 h-3 animate-spin" /> : <ScanFace className="w-3 h-3" />}
              <span>{faceMeshMatched ? "Khớp 468đ ✓" : "Khớp 468 điểm"}</span>
            </button>
          </div>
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

    if (retouchControl === "crop") {
      const crop: CropTransformConfig = { ...DEFAULT_CROP_CONFIG, ...(config.crop ?? {}) };
      const updateCrop = (patch: Partial<CropTransformConfig>, push = false) => {
        updateConfig({ crop: { ...crop, ...patch } }, push);
      };
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-300">Tỷ lệ khung hình</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => updateCrop({ flipH: !crop.flipH }, true)}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium flex items-center gap-1 ${
                  crop.flipH ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-300"
                }`}
                title="Lật ngang"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => updateCrop({ flipV: !crop.flipV }, true)}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium flex items-center gap-1 ${
                  crop.flipV ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-300"
                }`}
                title="Lật dọc"
              >
                <FlipVertical2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => updateConfig({ crop: { ...DEFAULT_CROP_CONFIG } }, true)}
                className="h-7 px-2 rounded-lg bg-zinc-900 text-[11px] text-zinc-400 hover:text-white"
              >
                Đặt lại
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar landscape:max-lg:flex-wrap lg:flex-wrap">
            {CROP_ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateCrop({ aspect: opt.id as CropAspectId }, true)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  crop.aspect === opt.id ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <CompactSlider
            label="Xoay nghiêng tự do"
            value={crop.rotateDeg}
            min={-45}
            max={45}
            unit="°"
            onChange={(v) => updateCrop({ rotateDeg: v })}
          />
          <div className="grid grid-cols-2 gap-2">
            <CompactSlider
              label="Phối cảnh ngang"
              value={crop.perspectiveX}
              min={-30}
              max={30}
              onChange={(v) => updateCrop({ perspectiveX: v })}
            />
            <CompactSlider
              label="Phối cảnh dọc"
              value={crop.perspectiveY}
              min={-30}
              max={30}
              onChange={(v) => updateCrop({ perspectiveY: v })}
            />
          </div>
        </div>
      );
    }

    if (retouchControl === "watermark") {
      const wm: WatermarkConfig = { ...DEFAULT_WATERMARK_CONFIG, ...(config.watermark ?? {}) };
      const updateWm = (patch: Partial<WatermarkConfig>, push = false) => {
        updateConfig({ watermark: { ...wm, ...patch } }, push);
      };
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-300">Khung Ký Tên & Thông Số EXIF</span>
            <button
              type="button"
              onClick={() => updateWm({ enabled: !wm.enabled }, true)}
              className={`h-7 px-3 rounded-lg text-[11px] font-semibold transition-colors ${
                wm.enabled ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-400"
              }`}
            >
              {wm.enabled ? "Đang bật" : "Bật chữ ký"}
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar landscape:max-lg:flex-wrap lg:flex-wrap">
            {WATERMARK_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateWm({ enabled: true, style: opt.id }, true)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  wm.enabled && wm.style === opt.id
                    ? "bg-zinc-100 text-zinc-950"
                    : "bg-zinc-900 text-zinc-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            <input
              type="text"
              maxLength={48}
              value={wm.authorName}
              onChange={(e) => updateWm({ enabled: true, authorName: e.target.value })}
              placeholder="Tên tác giả / Studio..."
              className="h-8 px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />
            <input
              type="text"
              maxLength={64}
              value={wm.cameraSpec}
              onChange={(e) => updateWm({ enabled: true, cameraSpec: e.target.value })}
              placeholder="50mm · f/1.8 · 1/250s · ISO 100"
              className="h-8 px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-mono text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />
            <input
              type="text"
              maxLength={48}
              value={wm.locationText}
              onChange={(e) => updateWm({ enabled: true, locationText: e.target.value })}
              placeholder="Địa điểm chụp (VD: Đà Lạt, Việt Nam)..."
              className="h-8 px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />
          </div>

          <CompactSlider
            label="Độ rõ chữ ký"
            value={wm.opacity}
            min={20}
            max={100}
            unit="%"
            onChange={(v) => updateWm({ enabled: true, opacity: v })}
          />
        </div>
      );
    }

    if (retouchControl === "stickers") {
      const stickers = config.stickers ?? [];
      const selectedSticker = stickers.find((s) => s.id === selectedStickerId) ?? null;
      const addSticker = (item: Omit<StickerItem, "id" | "x" | "y" | "scale" | "rotation">) => {
        const id = `stk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
        const next: StickerItem = {
          id,
          ...item,
          x: 0.5 + (Math.random() - 0.5) * 0.18,
          y: 0.28 + (Math.random() - 0.5) * 0.16,
          scale: item.kind === "text" ? 1.15 : 1.0,
          rotation: Math.round((Math.random() - 0.5) * 14),
        };
        updateConfig({ stickers: [...stickers, next] }, true);
        setSelectedStickerId(id);
      };
      const updateSelectedSticker = (patch: Partial<StickerItem>) => {
        if (!selectedStickerId) return;
        updateConfig({
          stickers: stickers.map((s) => (s.id === selectedStickerId ? { ...s, ...patch } : s)),
        });
      };

      return (
        <div className="space-y-2.5">
          {/* Artistic Text Sticker Composer */}
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={28}
              value={customTextInput}
              onChange={(e) => setCustomTextInput(e.target.value)}
              placeholder="Thêm chữ nghệ thuật lên ảnh..."
              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />
            <button
              type="button"
              onClick={() => {
                const txt = customTextInput.trim();
                if (!txt) return;
                addSticker({
                  kind: "text",
                  content: txt,
                  color: customTextColor,
                  style: customTextStyle,
                });
                setCustomTextInput("");
              }}
              className="h-8 px-2.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold shrink-0"
            >
              + Chữ
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {([
                { id: "neon" as StickerTextStyle, label: "Neon" },
                { id: "glow" as StickerTextStyle, label: "Nổi" },
                { id: "pill" as StickerTextStyle, label: "Hộp" },
                { id: "comic" as StickerTextStyle, label: "Viền" },
              ]).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setCustomTextStyle(st.id);
                    if (selectedSticker?.kind === "text") updateSelectedSticker({ style: st.id });
                  }}
                  className={`h-6 px-2 rounded text-[10px] font-medium ${
                    customTextStyle === st.id ? "bg-zinc-100 text-zinc-950" : "bg-zinc-900 text-zinc-400"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              {DOODLE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCustomTextColor(c);
                    if (selectedSticker) updateSelectedSticker({ color: c });
                  }}
                  className={`w-4 h-4 rounded-full border ${
                    customTextColor === c ? "border-white scale-110" : "border-zinc-700"
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label="Màu chữ"
                />
              ))}
            </div>
          </div>

          {/* Selected Sticker Transform Controls */}
          {selectedSticker && (
            <div className="p-2 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-200 font-medium truncate">
                  Đang chọn: {selectedSticker.content} (kéo trên ảnh)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    updateConfig({ stickers: stickers.filter((s) => s.id !== selectedSticker.id) }, true);
                    setSelectedStickerId(null);
                  }}
                  className="text-rose-400 hover:text-rose-300 font-medium shrink-0 ml-2"
                >
                  Xóa
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <CompactSlider
                  label="Cỡ"
                  value={Math.round(selectedSticker.scale * 100)}
                  min={50}
                  max={230}
                  unit="%"
                  onChange={(v) => updateSelectedSticker({ scale: v / 100 })}
                />
                <CompactSlider
                  label="Xoay"
                  value={selectedSticker.rotation}
                  min={-45}
                  max={45}
                  unit="°"
                  onChange={(v) => updateSelectedSticker({ rotation: v })}
                />
              </div>
            </div>
          )}

          {/* Themed 3D Sticker Packs */}
          <div className="space-y-2">
            {STICKER_PACKS.map((pack) => (
              <div key={pack.category} className="space-y-1">
                <span className="text-[10px] font-medium text-zinc-500 block">{pack.category}</span>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar landscape:max-lg:flex-wrap lg:flex-wrap">
                  {pack.items.map((it, i) => (
                    <button
                      key={`${pack.category}_${i}`}
                      type="button"
                      onClick={() => addSticker({ kind: it.kind, content: it.content, color: it.color })}
                      className={
                        it.kind === "badge"
                          ? "h-7 px-2.5 rounded-full text-[10px] font-bold text-white shrink-0 border border-white/25 hover:scale-105 transition-transform"
                          : "w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-base flex items-center justify-center shrink-0 transition-transform hover:scale-110"
                      }
                      style={it.kind === "badge" ? { backgroundColor: it.color } : undefined}
                    >
                      {it.content}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (retouchControl === "doodle") {
      const doodles = config.doodles ?? [];
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {([
                { id: "neon" as DoodleBrushType, label: "Neon" },
                { id: "glitter" as DoodleBrushType, label: "Kim tuyến" },
                { id: "heart" as DoodleBrushType, label: "Trái tim" },
                { id: "marker" as DoodleBrushType, label: "Bút màu" },
              ]).map((br) => (
                <button
                  key={br.id}
                  type="button"
                  onClick={() => {
                    setCompareMode(false);
                    setDoodleBrush(br.id);
                  }}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap ${
                    doodleBrush === br.id ? "bg-rose-500 text-white" : "bg-zinc-900 text-zinc-300"
                  }`}
                >
                  {br.label}
                </button>
              ))}
            </div>
            {doodles.length > 0 && (
              <button
                type="button"
                onClick={() => updateConfig({ doodles: doodles.slice(0, -1) }, true)}
                className="text-[11px] text-zinc-400 hover:text-white whitespace-nowrap"
              >
                Lùi ({doodles.length})
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {DOODLE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDoodleColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${
                    doodleColor === c ? "border-white scale-110" : "border-zinc-700"
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label="Màu cọ vẽ"
                />
              ))}
            </div>
            {doodles.length > 0 && (
              <button
                type="button"
                onClick={() => updateConfig({ doodles: [] }, true)}
                className="text-[11px] text-rose-400 hover:text-rose-300"
              >
                Xóa nét vẽ
              </button>
            )}
          </div>

          <CompactSlider
            label="Cỡ nét vẽ (vẽ trực tiếp lên ảnh)"
            value={doodleSize}
            min={2}
            max={10}
            onChange={setDoodleSize}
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
      Exclude<RetouchControlId, "brush" | "crop" | "watermark" | "stickers" | "doodle" | "superres">,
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

    if (filterControl === "hslCurve") {
      const curve: ToneCurveConfig = { ...DEFAULT_TONE_CURVE_CONFIG, ...(config.toneCurve ?? {}) };
      const hsl = { ...createDefaultHslConfig(), ...(config.hsl ?? {}) };
      const activeBand = hsl[activeHslBand] ?? { h: 0, s: 0, l: 0 };
      const lut = buildToneCurveLut(curve);
      const curvePath = Array.from({ length: 33 }, (_, i) => {
        const idx = Math.min(255, i * 8);
        const x = (idx / 255) * 100;
        const y = 100 - (lut[idx] / 255) * 100;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(" ");

      const makeHistPath = (bins: number[]) => {
        if (!bins.length) return "";
        const step = 100 / Math.max(1, bins.length - 1);
        const pts = bins.map((v, idx) => `${(idx * step).toFixed(1)},${(100 - v * 88).toFixed(1)}`);
        return `M0,100 L${pts.join(" L")} L100,100 Z`;
      };

      const updateCurve = (patch: Partial<ToneCurveConfig>) => {
        updateConfig({ toneCurve: { ...curve, ...patch } });
      };
      const updateHslBand = (patch: Partial<{ h: number; s: number; l: number }>) => {
        updateConfig({
          hsl: {
            ...hsl,
            [activeHslBand]: { ...activeBand, ...patch },
          },
        });
      };

      return (
        <div className="space-y-2.5">
          {/* Live RGB Histogram + 5-Point Tone Curve SVG */}
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-zinc-200">Đường Cong Ánh Sáng & Histogram</span>
            <button
              type="button"
              onClick={() =>
                updateConfig(
                  { toneCurve: { ...DEFAULT_TONE_CURVE_CONFIG }, hsl: createDefaultHslConfig() },
                  true
                )
              }
              className="text-zinc-400 hover:text-rose-400"
            >
              Đặt lại
            </button>
          </div>
          <div className="relative h-20 rounded-xl bg-zinc-950 border border-zinc-800/90 overflow-hidden">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
              {/* Subtle reference grid & diagonal */}
              <line x1="25" y1="0" x2="25" y2="100" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
              <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(255,255,255,0.09)" strokeWidth="0.6" />
              <line x1="75" y1="0" x2="75" y2="100" stroke="rgba(255,255,255,0.07)" strokeWidth="0.6" />
              <line x1="0" y1="100" x2="100" y2="0" stroke="rgba(255,255,255,0.16)" strokeWidth="0.7" strokeDasharray="2 2" />
              {histogram && (
                <>
                  <path d={makeHistPath(histogram.r)} fill="rgba(244,63,94,0.22)" />
                  <path d={makeHistPath(histogram.g)} fill="rgba(52,211,153,0.20)" />
                  <path d={makeHistPath(histogram.b)} fill="rgba(56,189,248,0.22)" />
                  <path d={makeHistPath(histogram.luma)} fill="rgba(255,255,255,0.14)" />
                </>
              )}
              <path d={curvePath} fill="none" stroke="#f43f5e" strokeWidth="2.2" />
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-x-2.5 gap-y-1.5">
            <CompactSlider label="Đen sâu" value={curve.blacks} min={-40} max={40} onChange={(v) => updateCurve({ blacks: v })} />
            <CompactSlider label="Vùng tối" value={curve.shadows} min={-40} max={40} onChange={(v) => updateCurve({ shadows: v })} />
            <CompactSlider label="Trung tính" value={curve.midtones} min={-40} max={40} onChange={(v) => updateCurve({ midtones: v })} />
            <CompactSlider label="Vùng sáng" value={curve.highlights} min={-40} max={40} onChange={(v) => updateCurve({ highlights: v })} />
          </div>
          <CompactSlider label="Trắng sáng" value={curve.whites} min={-40} max={40} onChange={(v) => updateCurve({ whites: v })} />

          {/* 8-Band HSL Color Mixer */}
          <div className="pt-2 border-t border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-zinc-200">HSL 8 Kênh Màu</span>
              <span className="text-zinc-400">
                Kênh: {HSL_BAND_META.find((b) => b.id === activeHslBand)?.label}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 overflow-x-auto no-scrollbar">
              {HSL_BAND_META.map((band) => {
                const bVal = hsl[band.id];
                const dirty = bVal && (bVal.h !== 0 || bVal.s !== 0 || bVal.l !== 0);
                const selected = activeHslBand === band.id;
                return (
                  <button
                    key={band.id}
                    type="button"
                    onClick={() => setActiveHslBand(band.id)}
                    className={`relative flex flex-col items-center gap-0.5 px-1.5 py-1 rounded-lg shrink-0 transition ${
                      selected ? "bg-zinc-800 ring-1 ring-white/40" : "hover:bg-zinc-900"
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-white/25"
                      style={{ backgroundColor: band.hex }}
                    />
                    <span className="text-[9px] text-zinc-300">{band.label}</span>
                    {dirty && (
                      <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-rose-400" />
                    )}
                  </button>
                );
              })}
            </div>
            <CompactSlider label="Sắc độ (Hue)" value={activeBand.h} min={-50} max={50} onChange={(v) => updateHslBand({ h: v })} />
            <CompactSlider label="Bão hòa (Sat)" value={activeBand.s} min={-50} max={50} onChange={(v) => updateHslBand({ s: v })} />
            <CompactSlider label="Độ sáng (Lum)" value={activeBand.l} min={-50} max={50} onChange={(v) => updateHslBand({ l: v })} />
          </div>
        </div>
      );
    }

    if (filterControl === "artStyle") {
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Biến Hình Nghệ Thuật 1-Chạm (Xử lý ngay trên máy)</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 landscape:max-lg:flex-wrap lg:flex-wrap">
            {ART_STYLE_PRESETS.map((st) => {
              const active = (config.artStyle ?? "none") === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() =>
                    updateConfig(
                      {
                        artStyle: st.id as ArtStyleId,
                        artStyleStrength: st.id === "none" ? 0 : Math.max(config.artStyleStrength || 0, 78),
                      },
                      true
                    )
                  }
                  className="flex flex-col items-center gap-1 shrink-0 w-14"
                >
                  <div
                    className={`w-12 h-12 rounded-xl border-2 flex items-center justify-center ${
                      active ? "border-rose-500" : "border-zinc-800"
                    }`}
                    style={{ background: `linear-gradient(135deg, ${st.swatch[0]}, ${st.swatch[1]})` }}
                  >
                    <Brush className="w-4 h-4 text-white/90 drop-shadow" />
                  </div>
                  <span
                    className={`text-[10px] truncate w-full text-center ${
                      active ? "text-white font-semibold" : "text-zinc-400"
                    }`}
                  >
                    {st.name}
                  </span>
                </button>
              );
            })}
          </div>
          {(config.artStyle ?? "none") !== "none" && (
            <CompactSlider
              label="Cường độ nét vẽ nghệ thuật"
              value={config.artStyleStrength ?? 78}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => updateConfig({ artStyleStrength: v })}
            />
          )}
        </div>
      );
    }

    if (filterControl === "sky") {
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Đổi bầu trời tự động (giữ nguyên chủ thể)</span>
            {aiMaskLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />}
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 landscape:max-lg:flex-wrap lg:flex-wrap">
            {SKY_PRESETS.map((sky) => {
              const active = (config.skyPreset ?? "none") === sky.id;
              return (
                <button
                  key={sky.id}
                  type="button"
                  onClick={() =>
                    updateConfig(
                      {
                        skyPreset: sky.id as SkyPresetId,
                        skyStrength: sky.id === "none" ? 0 : Math.max(config.skyStrength || 0, 70),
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
                    style={{ background: `linear-gradient(135deg, ${sky.swatch[0]}, ${sky.swatch[1]})` }}
                  />
                  <span
                    className={`text-[10px] truncate w-full text-center ${
                      active ? "text-white font-semibold" : "text-zinc-400"
                    }`}
                  >
                    {sky.name}
                  </span>
                </button>
              );
            })}
          </div>
          {(config.skyPreset ?? "none") !== "none" && (
            <CompactSlider
              label="Cường độ bầu trời mới"
              value={config.skyStrength || 0}
              min={0}
              max={100}
              onChange={(v) => updateConfig({ skyStrength: v })}
            />
          )}
          <CompactSlider
            label="Tia nắng xuyên (Sunbeams)"
            value={config.sunbeamIntensity || 0}
            min={0}
            max={100}
            onChange={(v) => updateConfig({ sunbeamIntensity: v })}
          />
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

      {/* Mobile Portrait: vertical stack. Mobile Landscape: 2-column split. Desktop (lg+): balanced 3-column workstation! */}
      <div className="h-[calc(100dvh-92px)] landscape:max-lg:h-[calc(100dvh-42px)] lg:h-[calc(100dvh-92px)] lg:min-h-[600px] flex flex-col landscape:max-lg:grid landscape:max-lg:grid-cols-[minmax(0,1fr)_272px] lg:grid lg:grid-cols-[224px_minmax(0,1fr)_336px] xl:grid-cols-[248px_minmax(0,1fr)_356px] lg:gap-4 overflow-hidden">
        {/* DESKTOP LEFT COLUMN: Media Explorer & Quick Creative Tools Rail */}
        <aside className="hidden lg:flex flex-col min-w-0 h-full bg-[#111115] border border-zinc-800/80 rounded-2xl overflow-hidden">
          <div className="shrink-0 p-3 border-b border-zinc-800/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-zinc-200 tracking-tight">Thư viện ảnh</h2>
              <span className="text-[11px] text-zinc-500 font-mono-nums">{SAMPLE_ASSETS.length} mẫu</span>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-9 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-semibold text-zinc-100 flex items-center justify-center gap-1.5 transition-colors"
            >
              <ImagePlus className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>Tải ảnh từ máy</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-3 space-y-4">
            {/* Quick Sample Portrait Grid */}
            <div className="grid grid-cols-2 gap-2">
              {SAMPLE_ASSETS.map((sample) => {
                const active = sourceImageUrl === sample.url;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      onSelectSourceImage(sample.url, { caption: sample.caption, mood: sample.mood });
                      setAiNote(null);
                    }}
                    className={`group relative aspect-[4/5] rounded-xl overflow-hidden border transition-all ${
                      active
                        ? "border-rose-500 ring-2 ring-rose-500/35"
                        : "border-zinc-800/90 hover:border-zinc-600"
                    }`}
                    title={sample.title}
                  >
                    <img
                      src={sample.url}
                      alt={sample.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-2 pt-4 pb-1.5 text-left">
                      <span className="block text-[10px] font-medium text-zinc-100 truncate">
                        {sample.title}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Direct Creative Studio Launchers */}
            {onQuickTool && (
              <div className="pt-3.5 border-t border-zinc-800/70 space-y-2.5">
                <h3 className="text-xs font-semibold text-zinc-300">Xưởng sáng tạo</h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { id: "community_presets" as QuickToolAction, label: "Kho Màu", icon: Users, accent: "text-amber-300" },
                    { id: "hsl_curve" as QuickToolAction, label: "HSL & Curve", icon: SlidersHorizontal, accent: "text-sky-400" },
                    { id: "art_style" as QuickToolAction, label: "Nghệ thuật", icon: Brush, accent: "text-violet-400" },
                    { id: "crop_rotate" as QuickToolAction, label: "Cắt & Xoay", icon: Crop, accent: "text-emerald-400" },
                    { id: "watermark_exif" as QuickToolAction, label: "Ký tên EXIF", icon: Award, accent: "text-amber-400" },
                    { id: "makeup_studio" as QuickToolAction, label: "Trang điểm", icon: Sparkles, accent: "text-rose-400" },
                    { id: "sky_studio" as QuickToolAction, label: "Bầu trời", icon: CloudSun, accent: "text-amber-300" },
                    { id: "sticker_doodle" as QuickToolAction, label: "Sticker 3D", icon: Smile, accent: "text-pink-400" },
                    { id: "editorial_templates" as QuickToolAction, label: "Tạp chí", icon: BookOpen, accent: "text-violet-400" },
                    { id: "photobooth_4" as QuickToolAction, label: "Dải 4-Cut", icon: LayoutPanelTop, accent: "text-rose-300" },
                    { id: "id_photo" as QuickToolAction, label: "Ảnh thẻ", icon: IdCard, accent: "text-sky-400" },
                    { id: "scan_restore" as QuickToolAction, label: "Quét 4K", icon: ScanLine, accent: "text-emerald-400" },
                  ]).map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => onQuickTool(tool.id)}
                        className="h-9 px-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800/70 text-[11px] font-medium text-zinc-200 flex items-center gap-1.5 transition-colors min-w-0"
                      >
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${tool.accent}`} />
                        <span className="truncate">{tool.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="shrink-0 p-3 border-t border-zinc-800/70 grid grid-cols-2 gap-1.5 bg-[#0d0d11]">
            <button
              type="button"
              onClick={() => setBatchModalOpen(true)}
              className="h-8 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span>Hàng loạt</span>
            </button>
            {onOpenToolHub && (
              <button
                type="button"
                onClick={onOpenToolHub}
                className="h-8 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>Tất cả</span>
              </button>
            )}
          </div>
        </aside>

        {/* TOP (Portrait) / LEFT (Landscape) / CENTER (Desktop): Full-Bleed Photo Stage */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#09090b] lg:rounded-2xl lg:bg-[#111115] lg:border lg:border-zinc-800/80 overflow-hidden relative">
          {/* Sleek Single-Row Top Action Bar (strictly fits left pane in landscape with zero overlap!) */}
          <div className="shrink-0 flex items-center justify-between gap-1 px-2 lg:px-3.5 py-1.5 lg:py-2 lg:border-b lg:border-zinc-800/70 min-w-0">
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="lg:hidden h-7 w-7 sm:h-8 sm:w-8 landscape:max-lg:h-7 landscape:max-lg:w-7 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-medium flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
                aria-label="Tải ảnh lên"
                title="Tải ảnh từ máy"
              >
                <ImagePlus className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setShowSampleTray((v) => !v)}
                className={`lg:hidden h-7 px-1.5 sm:h-8 sm:px-2 landscape:max-lg:h-7 landscape:max-lg:w-7 landscape:max-lg:px-0 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                  showSampleTray ? "bg-zinc-100 text-zinc-950" : "bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                }`}
                aria-label="Ảnh mẫu"
                title="Chọn ảnh mẫu"
              >
                <Images className="w-3.5 h-3.5" />
                <span className="landscape:max-lg:hidden">Mẫu</span>
              </button>

              <button
                type="button"
                onClick={handleAiAutoBeauty}
                disabled={aiLoading || !sourceImg}
                className="h-7 px-2 sm:h-8 landscape:max-lg:h-7 landscape:max-lg:px-1.5 lg:h-8 lg:px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px] lg:text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                title="AI Làm Đẹp 1-Chạm"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                <span className="landscape:max-lg:hidden">AI Đẹp</span>
                <span className="hidden landscape:max-lg:inline">AI</span>
              </button>

              {onOpenToolHub && (
                <button
                  type="button"
                  onClick={onOpenToolHub}
                  className="lg:hidden h-7 w-7 sm:h-8 sm:w-auto sm:px-2 landscape:max-lg:h-7 landscape:max-lg:w-7 landscape:max-lg:px-0 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-medium flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
                  aria-label="Công cụ Studio"
                  title="Tất cả công cụ (4-Cut, Ghép ảnh, Quét ảnh...)"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-rose-400" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setBatchModalOpen(true)}
                className="hidden portrait:flex lg:hidden h-8 w-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-medium items-center justify-center gap-1 whitespace-nowrap shrink-0"
                title="Chỉnh hàng loạt"
              >
                <Layers className="w-3.5 h-3.5" />
              </button>

              {/* Desktop clean inline status metadata (zero pills) */}
              <div className="hidden lg:flex items-center gap-1.5 pl-2 text-xs text-zinc-400 min-w-0 truncate">
                <span className="truncate text-zinc-300">{getFilterById(config.filterId).name}</span>
                {config.superResScale > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-rose-400 font-mono-nums shrink-0">{config.superResScale}× Siêu Nét</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={historyStack.length === 0}
                className="w-7 h-7 lg:w-8 lg:h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-30 flex items-center justify-center"
                aria-label="Hoàn tác"
                title="Hoàn tác"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="w-7 h-7 lg:w-8 lg:h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800 flex items-center justify-center"
                aria-label="Đặt lại"
                title="Đặt lại"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCompareMode((v) => !v)}
                className={`w-7 h-7 lg:w-8 lg:h-8 rounded-lg flex items-center justify-center ${
                  compareMode ? "bg-rose-500 text-white" : "text-zinc-300 hover:bg-zinc-800"
                }`}
                aria-label="So sánh trước sau"
                title="So sánh"
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onPointerDown={() => setHoldingOriginal(true)}
                onPointerUp={() => setHoldingOriginal(false)}
                onPointerLeave={() => setHoldingOriginal(false)}
                onPointerCancel={() => setHoldingOriginal(false)}
                className="hidden portrait:flex lg:flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800 items-center justify-center"
                aria-label="Giữ xem ảnh gốc"
                title="Giữ xem ảnh gốc"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleSaveMoment}
                disabled={savingSetlog || !sourceImg}
                className="hidden lg:flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800 items-center justify-center disabled:opacity-40"
                aria-label="Lưu Nhật Ký"
                title="Lưu Nhật Ký"
              >
                {savingSetlog ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleExportPhoto}
                disabled={exporting || !sourceImg}
                className="h-7 lg:h-8 px-2 lg:px-2.5 ml-0.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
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

          {/* Photo Viewport (auto-fills all available vertical space above dock with zero clipping!) */}
          <div
            ref={viewportRef}
            className="flex-1 min-h-0 relative flex items-center justify-center p-1.5 lg:p-4 select-none overflow-hidden"
          >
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
                  } else if (activeGroup === "retouch" && retouchControl === "doodle") {
                    const newStroke: DoodleStroke = {
                      id: `dd_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                      brush: doodleBrush,
                      color: doodleColor,
                      size: doodleSize,
                      points: [{ x: nx, y: ny }],
                    };
                    activeDoodleRef.current = newStroke;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateConfig({ doodles: [...(config.doodles ?? []), newStroke] }, true);
                  } else if (zoomLevel > 1) {
                    panStartRef.current = {
                      x: e.clientX,
                      y: e.clientY,
                      ox: panOffset.x,
                      oy: panOffset.y,
                    };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }
                }}
                onWheel={(e) => {
                  if (e.ctrlKey || e.metaKey || zoomLevel > 1) {
                    e.preventDefault();
                    adjustZoom(e.deltaY < 0 ? 0.5 : -0.5);
                  }
                }}
                onDoubleClick={() => {
                  if (compareMode || activeGroup === "retouch") return;
                  if (zoomLevel > 1) resetZoom();
                  else setZoomLevel(2);
                }}
                onPointerMove={(e) => {
                  if (compareMode && draggingSplitRef.current) {
                    updateSplitFromClientX(e.clientX);
                  } else if (draggingPin) {
                    updatePinFromPointer(draggingPin, e.clientX, e.clientY);
                  } else if (draggingStickerId) {
                    const rect = editedCanvasRef.current?.getBoundingClientRect();
                    if (!rect || rect.width <= 0 || rect.height <= 0) return;
                    const nx = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
                    const ny = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
                    const nextStickers = (config.stickers ?? []).map((st) =>
                      st.id === draggingStickerId ? { ...st, x: nx, y: ny } : st
                    );
                    updateConfig({ stickers: nextStickers });
                  } else if (activeDoodleRef.current && activeGroup === "retouch" && retouchControl === "doodle") {
                    const rect = editedCanvasRef.current?.getBoundingClientRect();
                    if (!rect || rect.width <= 0 || rect.height <= 0) return;
                    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
                    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
                    const cur = activeDoodleRef.current;
                    const lastPt = cur.points[cur.points.length - 1];
                    if (lastPt && Math.hypot(nx - lastPt.x, ny - lastPt.y) < 0.008) return;
                    const updatedStroke: DoodleStroke = {
                      ...cur,
                      points: [...cur.points, { x: nx, y: ny }],
                    };
                    activeDoodleRef.current = updatedStroke;
                    const existing = config.doodles ?? [];
                    const replaced = existing.some((d) => d.id === cur.id)
                      ? existing.map((d) => (d.id === cur.id ? updatedStroke : d))
                      : [...existing, updatedStroke];
                    updateConfig({ doodles: replaced });
                  } else if (panStartRef.current && zoomLevel > 1) {
                    const dx = e.clientX - panStartRef.current.x;
                    const dy = e.clientY - panStartRef.current.y;
                    const limit = 240 * zoomLevel;
                    setPanOffset({
                      x: Math.max(-limit, Math.min(limit, panStartRef.current.ox + dx)),
                      y: Math.max(-limit, Math.min(limit, panStartRef.current.oy + dy)),
                    });
                  }
                }}
                onPointerUp={() => {
                  draggingSplitRef.current = false;
                  setDraggingPin(null);
                  setDraggingStickerId(null);
                  activeDoodleRef.current = null;
                  panStartRef.current = null;
                }}
                onPointerCancel={() => {
                  draggingSplitRef.current = false;
                  setDraggingPin(null);
                  setDraggingStickerId(null);
                  activeDoodleRef.current = null;
                  panStartRef.current = null;
                }}
                style={
                  viewportSize.w > 0 && viewportSize.h > 0 && canvasDims.w > 0 && canvasDims.h > 0
                    ? (() => {
                        const scale = Math.min(
                          viewportSize.w / canvasDims.w,
                          viewportSize.h / canvasDims.h
                        );
                        return {
                          width: `${Math.max(60, Math.floor(canvasDims.w * scale))}px`,
                          height: `${Math.max(60, Math.floor(canvasDims.h * scale))}px`,
                          transform:
                            zoomLevel > 1
                              ? `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomLevel})`
                              : undefined,
                          transition: panStartRef.current ? "none" : "transform 120ms ease-out",
                        };
                      })()
                    : undefined
                }
                className={`relative flex items-center justify-center max-w-full max-h-full overflow-hidden rounded-xl shadow-2xl shadow-black/60 ${
                  compareMode
                    ? "cursor-ew-resize touch-none"
                    : (activeGroup === "retouch" &&
                        (retouchControl === "brush" || retouchControl === "doodle")) ||
                      (activeGroup === "cutout" && cutoutBrush !== "none") ||
                      (activeGroup === "beauty" && beautyControl === "portraitBokeh" && config.portraitBokeh > 0)
                    ? "cursor-crosshair touch-none"
                    : zoomLevel > 1
                    ? "cursor-grab active:cursor-grabbing touch-none"
                    : ""
                }`}
              >
                <canvas
                  ref={editedCanvasRef}
                  className="block w-full h-full object-contain"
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

                {/* Interactive Draggable Sticker & Text Handles when in Sticker Mode */}
                {activeGroup === "retouch" &&
                  retouchControl === "stickers" &&
                  !compareMode &&
                  (config.stickers ?? []).length > 0 && (
                    <div className="absolute inset-0 pointer-events-none">
                      {(config.stickers ?? []).map((st) => {
                        const isSelected = selectedStickerId === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedStickerId(st.id);
                              setDraggingStickerId(st.id);
                              e.currentTarget.setPointerCapture(e.pointerId);
                            }}
                            onPointerMove={(e) => {
                              if (draggingStickerId !== st.id) return;
                              e.stopPropagation();
                              const rect = editedCanvasRef.current?.getBoundingClientRect();
                              if (!rect || rect.width <= 0 || rect.height <= 0) return;
                              const nx = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
                              const ny = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
                              const nextStickers = (config.stickers ?? []).map((item) =>
                                item.id === st.id ? { ...item, x: nx, y: ny } : item
                              );
                              updateConfig({ stickers: nextStickers });
                            }}
                            onPointerUp={(e) => {
                              e.stopPropagation();
                              setDraggingStickerId(null);
                            }}
                            style={{ left: `${st.x * 100}%`, top: `${st.y * 100}%` }}
                            className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-xl border-2 border-dashed touch-none cursor-grab active:cursor-grabbing transition-colors ${
                              isSelected
                                ? "border-rose-400 bg-rose-500/10"
                                : "border-white/45 hover:border-white/80"
                            }`}
                            aria-label="Kéo vị trí sticker"
                          />
                        );
                      })}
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

                {/* Golden Rule-of-Thirds Grid Overlay during Crop & Straighten */}
                {activeGroup === "retouch" && retouchControl === "crop" && !compareMode && (
                  <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute inset-y-0 left-1/3 w-px bg-amber-300/45" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-amber-300/45" />
                    <div className="absolute inset-x-0 top-1/3 h-px bg-amber-300/45" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-amber-300/45" />
                    <div className="absolute inset-0 border border-amber-300/50 rounded-xl" />
                  </div>
                )}

                {holdingOriginal && (
                  <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md bg-zinc-950/80 text-xs font-medium text-zinc-200 pointer-events-none">
                    Ảnh Gốc
                  </div>
                )}
              </div>
            )}

            {/* Ultra-Compact Floating 400% Zoom HUD (bottom-right of viewport, zero clutter) */}
            {!imgError && (
              <div className="absolute bottom-2 right-2 z-20 flex items-center gap-0.5 rounded-lg bg-zinc-950/80 backdrop-blur-md border border-white/10 p-0.5 shadow-lg">
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.5)}
                  disabled={zoomLevel <= 1}
                  className="w-6 h-6 rounded-md text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-30 flex items-center justify-center"
                  aria-label="Thu nhỏ"
                  title="Thu nhỏ (-)"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={resetZoom}
                  className="px-1.5 h-6 rounded-md text-[10px] font-mono font-semibold text-zinc-200 hover:bg-white/10"
                  title="Đặt lại 100% (Phím 0)"
                >
                  {Math.round(zoomLevel * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.5)}
                  disabled={zoomLevel >= 4}
                  className="w-6 h-6 rounded-md text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-30 flex items-center justify-center"
                  aria-label="Phóng to 400%"
                  title="Phóng to (+)"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                {zoomLevel > 1 && (
                  <button
                    type="button"
                    onClick={resetZoom}
                    className="w-6 h-6 rounded-md text-rose-300 hover:bg-white/10 flex items-center justify-center"
                    aria-label="Vừa màn hình"
                    title="Vừa màn hình"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Desktop Footer Quick Shortcuts (hidden on mobile to keep screen ultra-clean!) */}
          <div className="hidden lg:flex items-center justify-between gap-2 px-4 py-2.5 border-t border-zinc-800/70 bg-[#0d0d11]">
            <div className="flex items-center gap-3 text-xs text-zinc-400 font-mono-nums">
              {canvasDims.w > 0 && canvasDims.h > 0 && (
                <span>
                  {canvasDims.w} × {canvasDims.h} px
                </span>
              )}
              <span className="hidden xl:inline text-[11px] font-sans text-zinc-500">
                Phím tắt: Space so sánh · Ctrl+Z lùi · Ctrl+S lưu · +/- zoom
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveMoment}
                disabled={savingSetlog}
                className="h-8 px-3 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Lưu Nhật Ký</span>
              </button>
              <button
                type="button"
                onClick={onOpenQuoteStudio}
                className="h-8 px-3 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors"
              >
                <Quote className="w-3.5 h-3.5" />
                <span>Thẻ Quote</span>
              </button>
              <button
                type="button"
                onClick={onOpenVideoStudio}
                className="h-8 px-3 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors"
              >
                <Film className="w-3.5 h-3.5" />
                <span>Xuất Video</span>
              </button>
            </div>
          </div>
        </section>

        {/* BOTTOM (Portrait Ultra-Compact Dock) / RIGHT (Landscape & Desktop Side Inspector) */}
        <aside className="shrink-0 w-full min-w-0 landscape:max-lg:h-full lg:h-full bg-[#111115] border-t landscape:max-lg:border-t-0 landscape:max-lg:border-l lg:border border-zinc-800/80 lg:rounded-2xl flex flex-col overflow-hidden">
          {/* 1. Active Single Control / Swatch Grid (Bottom-first in Portrait, Main Scroll Body in Landscape & Desktop) */}
          <div className="order-1 landscape:max-lg:order-3 lg:order-3 px-3 py-2 landscape:max-lg:flex-1 landscape:max-lg:overflow-y-auto landscape:max-lg:studio-scroll lg:p-4 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:studio-scroll">
            {activeGroup === "beauty" && renderBeautyActiveControl()}
            {activeGroup === "reshape" && renderReshapeActiveControl()}
            {activeGroup === "cutout" && renderCutoutActiveControl()}
            {activeGroup === "retouch" && renderRetouchActiveControl()}
            {activeGroup === "filters" && renderFiltersActiveControl()}
          </div>

          {/* 2. Ultra-Slim Flat Single-Line Sub-Tool Strip */}
          <div className="order-2 shrink-0 px-2.5 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar border-t landscape:max-lg:border-t-0 landscape:max-lg:border-b lg:border-t-0 lg:border-b border-zinc-800/60">
            {activeGroup === "beauty" &&
              BEAUTY_CONTROLS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setBeautyControl(c.id)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                      className={`h-7 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                  className="h-7 px-2 rounded-md text-[11px] font-medium text-rose-400 whitespace-nowrap shrink-0"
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
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                { id: "hslCurve" as FilterControlId, label: "HSL & Curve" },
                { id: "artStyle" as FilterControlId, label: "Nghệ thuật" },
                { id: "sky" as FilterControlId, label: "Bầu trời" },
                { id: "effects" as FilterControlId, label: "Hiệu ứng" },
                { id: "frames" as FilterControlId, label: "Khung ảnh" },
                { id: "bloom" as FilterControlId, label: "Tỏa sáng" },
              ]).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFilterControl(c.id)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    filterControl === c.id
                      ? "bg-zinc-100 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {c.label}
                </button>
              ))}
          </div>

          {/* 3. Compact 5-Category Bar (Bottom in Portrait, Top in Landscape & Desktop) */}
          <div className="order-3 landscape:max-lg:order-1 lg:order-1 shrink-0 grid grid-cols-5 border-t landscape:max-lg:border-t-0 landscape:max-lg:border-b lg:border-t-0 lg:border-b border-zinc-800/80 bg-[#0d0d10]">
            {TOOL_GROUPS.map((grp) => {
              const Icon = grp.icon;
              const isActive = activeGroup === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => setActiveGroup(grp.id)}
                  className={`relative h-[40px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    isActive ? "text-rose-400" : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {isActive && (
                    <span className="absolute top-0 landscape:max-lg:top-auto landscape:max-lg:bottom-0 lg:top-auto lg:bottom-0 inset-x-3 h-[2px] bg-rose-500 rounded-full" />
                  )}
                  <Icon className="w-3.5 h-3.5 shrink-0" />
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
