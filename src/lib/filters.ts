import type {
  ArtStyleId,
  BackdropStyleId,
  BeautyConfig,
  BeautyQuickRecipe,
  CropAspectId,
  CropTransformConfig,
  CutoutConfig,
  CutoutEffectId,
  EyeLensId,
  EyeshadowToneId,
  FilterPreset,
  HairToneId,
  HslBandId,
  HslConfig,
  LipToneId,
  MakeupConfig,
  ReshapeConfig,
  SampleAsset,
  SkyPresetId,
  ToneCurveConfig,
  WatermarkConfig,
  WatermarkStyleId,
} from "../types/studio";

export const LIP_TONE_PRESETS: Array<{ id: LipToneId; name: string; rgb: [number, number, number]; hex: string }> = [
  { id: "rose", name: "Hồng Tự Nhiên", rgb: [214, 92, 112], hex: "#d65c70" },
  { id: "peach", name: "Cam Đào", rgb: [228, 122, 98], hex: "#e47a62" },
  { id: "terracotta", name: "Đất Tây", rgb: [184, 86, 74], hex: "#b8564a" },
  { id: "cherry", name: "Đỏ Cherry", rgb: [198, 44, 68], hex: "#c62c44" },
  { id: "berry", name: "Hồng Berry", rgb: [176, 62, 108], hex: "#b03e6c" },
  { id: "coral", name: "San Hô", rgb: [232, 102, 94], hex: "#e8665e" },
];

export const HAIR_TONE_PRESETS: Array<{
  id: HairToneId;
  name: string;
  rgb: [number, number, number];
  hex: string;
}> = [
  { id: "natural", name: "Tóc Gốc", rgb: [38, 34, 34], hex: "#27272a" },
  { id: "ash_brown", name: "Nâu Tây Lạnh", rgb: [138, 108, 86], hex: "#8a6c56" },
  { id: "milk_tea", name: "Trà Sữa Kem", rgb: [178, 146, 116], hex: "#b29274" },
  { id: "rose_pink", name: "Hồng Khói", rgb: [204, 122, 146], hex: "#cc7a92" },
  { id: "smoke_gray", name: "Xám Khói", rgb: [148, 154, 166], hex: "#949aa6" },
  { id: "wine_red", name: "Đỏ Rượu", rgb: [162, 54, 72], hex: "#a23648" },
  { id: "midnight_blue", name: "Xanh Đen", rgb: [56, 86, 148], hex: "#385694" },
  { id: "platinum_gold", name: "Vàng Bạch Kim", rgb: [214, 188, 134], hex: "#d6bc86" },
  { id: "lavender", name: "Tím Oải Hương", rgb: [152, 118, 188], hex: "#9876bc" },
];

export const EYE_LENS_PRESETS: Array<{
  id: EyeLensId;
  name: string;
  hex: string;
  ringHex: string;
}> = [
  { id: "none", name: "Mắt Gốc", hex: "#27272a", ringHex: "#18181b" },
  { id: "hazel", name: "Nâu Hạt Dẻ", hex: "#b07d4b", ringHex: "#5c3b1e" },
  { id: "gray_mist", name: "Xám Tây", hex: "#94a3b8", ringHex: "#334155" },
  { id: "ocean", name: "Xanh Biển", hex: "#38bdf8", ringHex: "#1e3a8a" },
  { id: "emerald", name: "Ngọc Lục Bảo", hex: "#34d399", ringHex: "#065f46" },
  { id: "amber_gold", name: "Hổ Phách", hex: "#f59e0b", ringHex: "#78350f" },
  { id: "violet_dream", name: "Tím Khói", hex: "#a78bfa", ringHex: "#4c1d95" },
];

export const EYESHADOW_PRESETS: Array<{
  id: EyeshadowToneId;
  name: string;
  hex: string;
  shimmerHex: string;
}> = [
  { id: "none", name: "Tắt", hex: "#3f3f46", shimmerHex: "#52525b" },
  { id: "peach_shimmer", name: "Đào Nhũ", hex: "#f59e8b", shimmerHex: "#fde68a" },
  { id: "rose_bronze", name: "Hồng Đất", hex: "#c96f7b", shimmerHex: "#fbcfe8" },
  { id: "champagne", name: "Sâm Panh", hex: "#d6b384", shimmerHex: "#fef3c7" },
  { id: "smoky_cocoa", name: "Nâu Khói", hex: "#7c5746", shimmerHex: "#d6b99c" },
  { id: "berry_plush", name: "Dâu Rượu", hex: "#9d446e", shimmerHex: "#f9a8d4" },
];

export const SKY_PRESETS: Array<{
  id: SkyPresetId;
  name: string;
  swatch: [string, string];
}> = [
  { id: "none", name: "Trời Gốc", swatch: ["#3f3f46", "#18181b"] },
  { id: "golden_sunset", name: "Hoàng Hôn", swatch: ["#fb923c", "#f43f5e"] },
  { id: "pink_clouds", name: "Mây Hồng", swatch: ["#f9a8d4", "#93c5fd"] },
  { id: "clear_azure", name: "Trời Xanh", swatch: ["#38bdf8", "#bae6fd"] },
  { id: "starry_night", name: "Đêm Sao", swatch: ["#1e1b4b", "#3b82f6"] },
  { id: "aurora_mist", name: "Cực Quang", swatch: ["#34d399", "#818cf8"] },
];

export const STICKER_PACKS: Array<{
  category: string;
  items: Array<{ kind: "emoji" | "badge"; content: string; color?: string }>;
}> = [
  {
    category: "Y2K & Lấp Lánh",
    items: [
      { kind: "emoji", content: "✨" },
      { kind: "emoji", content: "🦋" },
      { kind: "emoji", content: "🎀" },
      { kind: "emoji", content: "💫" },
      { kind: "emoji", content: "🪩" },
      { kind: "emoji", content: "🫧" },
      { kind: "badge", content: "GLOW UP", color: "#f43f5e" },
      { kind: "badge", content: "2026 VIBE", color: "#8b5cf6" },
    ],
  },
  {
    category: "Nhật Ký & Cảm Xúc",
    items: [
      { kind: "emoji", content: "🤍" },
      { kind: "emoji", content: "🌸" },
      { kind: "emoji", content: "☕" },
      { kind: "emoji", content: "🧸" },
      { kind: "emoji", content: "🍓" },
      { kind: "emoji", content: "🌙" },
      { kind: "badge", content: "DAILY MOOD", color: "#f59e0b" },
      { kind: "badge", content: "MEMORIES", color: "#10b981" },
    ],
  },
  {
    category: "Film & Lễ Hội",
    items: [
      { kind: "emoji", content: "🎞️" },
      { kind: "emoji", content: "📸" },
      { kind: "emoji", content: "🎄" },
      { kind: "emoji", content: "🥂" },
      { kind: "emoji", content: "🎇" },
      { kind: "emoji", content: "✈️" },
      { kind: "badge", content: "35MM FILM", color: "#fb923c" },
      { kind: "badge", content: "SPECIAL DAY", color: "#ec4899" },
    ],
  },
];

export const DEFAULT_MAKEUP_CONFIG: MakeupConfig = {
  eyeliner: 0,
  lashes: 0,
  eyebrow: 0,
  eyeshadow: 0,
  eyeshadowTone: "peach_shimmer",
  eyeLens: "none",
  lensOpacity: 55,
  catchlight: 0,
};

export const BACKDROP_PRESETS: Array<{
  id: BackdropStyleId;
  name: string;
  swatch: [string, string];
  ambientRgb: [number, number, number];
}> = [
  { id: "none", name: "Nền Gốc", swatch: ["#27272a", "#18181b"], ambientRgb: [255, 255, 255] },
  { id: "transparent", name: "Trong Suốt", swatch: ["#e4e4e7", "#71717a"], ambientRgb: [255, 255, 255] },
  { id: "studio_dark", name: "Studio Tối", swatch: ["#27272f", "#09090d"], ambientRgb: [215, 220, 235] },
  { id: "studio_cream", name: "Studio Kem", swatch: ["#f4ece2", "#ded2c2"], ambientRgb: [255, 246, 232] },
  { id: "sunset_glow", name: "Hoàng Hôn", swatch: ["#fb923c", "#be123c"], ambientRgb: [255, 178, 120] },
  { id: "ocean_breeze", name: "Biển Xanh", swatch: ["#38bdf8", "#0f766e"], ambientRgb: [158, 224, 245] },
  { id: "neon_city", name: "Phố Đêm", swatch: ["#312e81", "#e11d48"], ambientRgb: [232, 145, 210] },
  { id: "dreamy_blur", name: "Mờ Phông", swatch: ["#71717a", "#3f3f46"], ambientRgb: [255, 255, 255] },
  { id: "custom", name: "Ảnh Riêng", swatch: ["#f43f5e", "#f59e0b"], ambientRgb: [255, 245, 235] },
];

export const CUTOUT_EFFECT_OPTIONS: Array<{ id: CutoutEffectId; label: string }> = [
  { id: "none", label: "Chuẩn" },
  { id: "sticker_white", label: "Viền Sticker" },
  { id: "neon_rim", label: "Viền Neon" },
  { id: "drop_shadow", label: "Đổ Bóng" },
  { id: "halo_glow", label: "Hào Quang" },
  { id: "duotone_bg", label: "Nền Đen Trắng" },
];

export const DEFAULT_RESHAPE_CONFIG: ReshapeConfig = {
  vLineJaw: 0,
  noseSlim: 0,
  eyeEnlarge: 0,
  lipPlump: 0,
  legStretch: 0,
  waistSlim: 0,
  shoulderSlim: 0,
  bgProtect: true,
  points: {
    faceCenterX: 0.5,
    faceCenterY: 0.36,
    eyeLeftX: 0.43,
    eyeRightX: 0.57,
    eyeY: 0.33,
    noseY: 0.4,
    mouthY: 0.455,
    jawY: 0.485,
    legStartY: 0.68,
  },
};

export const DEFAULT_CUTOUT_CONFIG: CutoutConfig = {
  enabled: false,
  backdropId: "none",
  effect: "none",
  customBackdropUrl: "",
  edgeFeather: 32,
  threshold: 50,
  subjectLightMatch: 28,
  refineStrokes: [],
};

export const HSL_BAND_META: Array<{
  id: HslBandId;
  label: string;
  hex: string;
  centerDeg: number;
}> = [
  { id: "red", label: "Đỏ", hex: "#ef4444", centerDeg: 0 },
  { id: "orange", label: "Cam", hex: "#f97316", centerDeg: 32 },
  { id: "yellow", label: "Vàng", hex: "#eab308", centerDeg: 60 },
  { id: "green", label: "Lá", hex: "#22c55e", centerDeg: 120 },
  { id: "aqua", label: "Ngọc", hex: "#06b6d4", centerDeg: 180 },
  { id: "blue", label: "Lam", hex: "#3b82f6", centerDeg: 228 },
  { id: "purple", label: "Tím", hex: "#a855f7", centerDeg: 276 },
  { id: "magenta", label: "Hồng", hex: "#ec4899", centerDeg: 324 },
];

export function createDefaultHslConfig(): HslConfig {
  return {
    red: { h: 0, s: 0, l: 0 },
    orange: { h: 0, s: 0, l: 0 },
    yellow: { h: 0, s: 0, l: 0 },
    green: { h: 0, s: 0, l: 0 },
    aqua: { h: 0, s: 0, l: 0 },
    blue: { h: 0, s: 0, l: 0 },
    purple: { h: 0, s: 0, l: 0 },
    magenta: { h: 0, s: 0, l: 0 },
  };
}

export const DEFAULT_TONE_CURVE_CONFIG: ToneCurveConfig = {
  blacks: 0,
  shadows: 0,
  midtones: 0,
  highlights: 0,
  whites: 0,
};

export const DEFAULT_CROP_CONFIG: CropTransformConfig = {
  aspect: "original",
  rotateDeg: 0,
  flipH: false,
  flipV: false,
  perspectiveX: 0,
  perspectiveY: 0,
};

export const CROP_ASPECT_OPTIONS: Array<{ id: CropAspectId; label: string }> = [
  { id: "original", label: "Gốc" },
  { id: "1:1", label: "1:1" },
  { id: "4:5", label: "4:5" },
  { id: "3:4", label: "3:4" },
  { id: "9:16", label: "9:16" },
  { id: "3:2", label: "3:2" },
  { id: "16:9", label: "16:9" },
];

export const ART_STYLE_PRESETS: Array<{
  id: ArtStyleId;
  name: string;
  subtitle: string;
  swatch: [string, string];
}> = [
  { id: "none", name: "Tắt", subtitle: "Ảnh thật", swatch: ["#3f3f46", "#18181b"] },
  { id: "anime_ink", name: "Anime Nét Mực", subtitle: "Màu phẳng & viền mực", swatch: ["#f472b6", "#38bdf8"] },
  { id: "watercolor", name: "Màu Nước", subtitle: "Loang mềm giấy vẽ", swatch: ["#fb923c", "#a78bfa"] },
  { id: "pencil_sketch", name: "Phác Thảo Chì", subtitle: "Nét chì tinh tế", swatch: ["#e4e4e7", "#52525b"] },
  { id: "oil_paint", name: "Sơn Dầu", subtitle: "Cọ sơn cổ điển", swatch: ["#f59e0b", "#10b981"] },
  { id: "pop_art", name: "Pop Art", subtitle: "Tương phản rực rỡ", swatch: ["#f43f5e", "#facc15"] },
];

export const DEFAULT_WATERMARK_CONFIG: WatermarkConfig = {
  enabled: false,
  style: "exif_bar",
  authorName: "LumaSnap Studio",
  cameraSpec: "50mm · f/1.8 · 1/250s · ISO 100",
  locationText: "Sài Gòn, Việt Nam",
  opacity: 88,
};

export const WATERMARK_STYLE_OPTIONS: Array<{ id: WatermarkStyleId; label: string }> = [
  { id: "exif_bar", label: "Khung EXIF Gallery" },
  { id: "minimal_sig", label: "Ký Tên Góc Dưới" },
  { id: "corner_stamp", label: "Tem Nhiếp Ảnh" },
  { id: "diagonal_protect", label: "Bản Quyền Mờ" },
];

export const DEFAULT_BEAUTY_CONFIG: BeautyConfig = {
  skinSmooth: 38,
  skinBright: 16,
  rosyGlow: 12,
  blemishSoft: 24,
  eyeSharp: 32,
  slimFace: 0,

  reshape: {
    ...DEFAULT_RESHAPE_CONFIG,
    points: { ...DEFAULT_RESHAPE_CONFIG.points },
  },
  cutout: {
    ...DEFAULT_CUTOUT_CONFIG,
    refineStrokes: [],
  },

  lipTint: 0,
  lipTone: "rose",
  teethWhiten: 0,
  contour: 0,
  darkCircleRemove: 0,
  wrinkleSmooth: 0,
  evenSkinTone: 0,
  makeup: { ...DEFAULT_MAKEUP_CONFIG },
  hairTone: "natural",
  hairColorStrength: 0,
  hairShine: 0,
  portraitBokeh: 0,
  bokehFocusX: 0.5,
  bokehFocusY: 0.42,
  relightMode: "none",
  relightIntensity: 40,
  skyPreset: "none",
  skyStrength: 68,
  sunbeamIntensity: 0,
  retouchStrokes: [],
  stickers: [],
  doodles: [],

  superResScale: 1,
  denoise: 12,
  clarity: 16,

  exposure: 4,
  contrast: 6,
  highlights: -4,
  shadows: 8,
  warmth: 2,
  saturation: 4,
  vibrance: 10,

  hsl: createDefaultHslConfig(),
  toneCurve: { ...DEFAULT_TONE_CURVE_CONFIG },
  crop: { ...DEFAULT_CROP_CONFIG },
  artStyle: "none",
  artStyleStrength: 78,
  watermark: { ...DEFAULT_WATERMARK_CONFIG },

  bloom: 10,
  grain: 0,
  vignette: 0,

  filterId: "seoul_dew",
  filterStrength: 55,
  effectOverlay: "none",
  frameStyle: "none",
  captionOverlay: "",
};

export const NEUTRAL_BEAUTY_CONFIG: BeautyConfig = {
  skinSmooth: 0,
  skinBright: 0,
  rosyGlow: 0,
  blemishSoft: 0,
  eyeSharp: 0,
  slimFace: 0,
  reshape: {
    ...DEFAULT_RESHAPE_CONFIG,
    points: { ...DEFAULT_RESHAPE_CONFIG.points },
  },
  cutout: {
    ...DEFAULT_CUTOUT_CONFIG,
    refineStrokes: [],
  },
  lipTint: 0,
  lipTone: "rose",
  teethWhiten: 0,
  contour: 0,
  darkCircleRemove: 0,
  wrinkleSmooth: 0,
  evenSkinTone: 0,
  makeup: { ...DEFAULT_MAKEUP_CONFIG },
  hairTone: "natural",
  hairColorStrength: 0,
  hairShine: 0,
  portraitBokeh: 0,
  bokehFocusX: 0.5,
  bokehFocusY: 0.42,
  relightMode: "none",
  relightIntensity: 0,
  skyPreset: "none",
  skyStrength: 0,
  sunbeamIntensity: 0,
  retouchStrokes: [],
  stickers: [],
  doodles: [],
  superResScale: 1,
  denoise: 0,
  clarity: 0,
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  warmth: 0,
  saturation: 0,
  vibrance: 0,
  hsl: createDefaultHslConfig(),
  toneCurve: { ...DEFAULT_TONE_CURVE_CONFIG },
  crop: { ...DEFAULT_CROP_CONFIG },
  artStyle: "none",
  artStyleStrength: 0,
  watermark: { ...DEFAULT_WATERMARK_CONFIG },
  bloom: 0,
  grain: 0,
  vignette: 0,
  filterId: "original",
  filterStrength: 0,
  effectOverlay: "none",
  frameStyle: "none",
  captionOverlay: "",
};

export const SAMPLE_ASSETS: SampleAsset[] = [
  {
    id: "sample_portrait",
    title: "Nắng Sớm Quán Quen",
    subtitle: "Chân dung ánh sáng tự nhiên",
    url: "/src/assets/images/sample_portrait_studio_1797560681966.jpg",
    mood: "Nắng sớm",
    location: "Quận 3, Sài Gòn",
    caption: "Một buổi sáng dịu nắng bên khung cửa sổ",
    aspect: "3:4",
  },
  {
    id: "sample_street",
    title: "Chiều Vàng Phố Cây",
    subtitle: "Chân dung ngoại cảnh Golden Hour",
    url: "/src/assets/images/sample_street_golden_1797560683293.jpg",
    mood: "Thư giãn",
    location: "Nguyễn Đình Chiểu",
    caption: "Nắng chiều rơi nhẹ trên hàng me xanh",
    aspect: "3:4",
  },
  {
    id: "sample_matcha",
    title: "Matcha & Bánh Sừng Bò",
    subtitle: "Khoảnh khắc vuông 1:1",
    url: "/src/assets/images/sample_cafe_locket_1797560684564.jpg",
    mood: "Cà phê",
    location: "Thảo Điền",
    caption: "Nạp lại năng lượng giữa tuần cùng matcha lạnh",
    aspect: "1:1",
  },
  {
    id: "sample_night",
    title: "Phố Đêm Rực Đèn",
    subtitle: "Chân dung đêm khử nhiễu & siêu nét",
    url: "/src/assets/images/sample_night_neon_1797560684374.jpg",
    mood: "Đêm phố",
    location: "Phố Cổ Hà Nội",
    caption: "Hương phở đêm và ánh đèn vàng rực rỡ",
    aspect: "3:4",
  },
  {
    id: "sample_beach",
    title: "Hoàng Hôn Biển Dịu",
    subtitle: "Nhật ký du lịch màu phim",
    url: "/src/assets/images/sample_coastal_sunset_1797560683659.jpg",
    mood: "Bình yên",
    location: "Phú Quốc",
    caption: "Giữ lại sắc cam đào cuối ngày trước khi tối hẳn",
    aspect: "1:1",
  },
];

export const FILTER_PRESETS: FilterPreset[] = [
  {
    id: "original",
    name: "Ảnh Gốc",
    category: "Tự Nhiên",
    swatch: ["#52525b", "#27272a"],
    grade: {
      rGain: 1,
      gGain: 1,
      bGain: 1,
      contrast: 0,
      saturation: 0,
      brightness: 0,
      fade: 0,
      shadowTint: [0, 0, 0],
      highlightTint: [0, 0, 0],
    },
  },
  {
    id: "seoul_dew",
    name: "Seoul Dew",
    category: "Hàn Quốc",
    swatch: ["#fbcfe8", "#fde68a"],
    grade: {
      rGain: 1.03,
      gGain: 1.01,
      bGain: 1.04,
      contrast: -4,
      saturation: 6,
      brightness: 8,
      fade: 6,
      shadowTint: [6, 4, 12],
      highlightTint: [10, 6, 8],
      bloomBoost: 12,
    },
  },
  {
    id: "peach_milk",
    name: "Peach Milk",
    category: "Tỏa Sáng",
    swatch: ["#fda4af", "#fed7aa"],
    grade: {
      rGain: 1.07,
      gGain: 1.01,
      bGain: 0.97,
      contrast: -5,
      saturation: 10,
      brightness: 9,
      fade: 8,
      shadowTint: [10, 4, 6],
      highlightTint: [14, 7, 4],
      bloomBoost: 16,
    },
  },
  {
    id: "tokyo_soft",
    name: "Tokyo Soft",
    category: "Hàn Quốc",
    swatch: ["#bae6fd", "#e0e7ff"],
    grade: {
      rGain: 0.97,
      gGain: 1.02,
      bGain: 1.07,
      contrast: -6,
      saturation: -6,
      brightness: 7,
      fade: 10,
      shadowTint: [0, 8, 16],
      highlightTint: [6, 10, 14],
    },
  },
  {
    id: "porcelain",
    name: "Da Sứ Mịn",
    category: "Tỏa Sáng",
    swatch: ["#fce7f3", "#f4f4f5"],
    grade: {
      rGain: 1.02,
      gGain: 1.02,
      bGain: 1.05,
      contrast: -3,
      saturation: -4,
      brightness: 12,
      fade: 5,
      shadowTint: [5, 5, 10],
      highlightTint: [8, 8, 12],
      bloomBoost: 14,
    },
  },
  {
    id: "rose_quartz",
    name: "Rose Quartz",
    category: "Tỏa Sáng",
    swatch: ["#f43f5e", "#fbcfe8"],
    grade: {
      rGain: 1.08,
      gGain: 0.98,
      bGain: 1.03,
      contrast: 4,
      saturation: 12,
      brightness: 5,
      fade: 4,
      shadowTint: [12, 0, 10],
      highlightTint: [14, 6, 10],
      bloomBoost: 15,
    },
  },
  {
    id: "honey_glow",
    name: "Honey Glow",
    category: "Tỏa Sáng",
    swatch: ["#f59e0b", "#fef08a"],
    grade: {
      rGain: 1.08,
      gGain: 1.03,
      bGain: 0.91,
      contrast: 5,
      saturation: 14,
      brightness: 6,
      fade: 4,
      shadowTint: [12, 6, 0],
      highlightTint: [18, 12, 0],
      bloomBoost: 18,
    },
  },
  {
    id: "creamy_latte",
    name: "Creamy Latte",
    category: "Tự Nhiên",
    swatch: ["#d6b99c", "#f5e6d3"],
    grade: {
      rGain: 1.04,
      gGain: 1.01,
      bGain: 0.94,
      contrast: -4,
      saturation: -8,
      brightness: 5,
      fade: 12,
      shadowTint: [10, 6, 2],
      highlightTint: [12, 9, 4],
    },
  },
  {
    id: "sakura_mist",
    name: "Sakura Mist",
    category: "Hàn Quốc",
    swatch: ["#f9a8d4", "#ddd6fe"],
    grade: {
      rGain: 1.06,
      gGain: 0.99,
      bGain: 1.06,
      contrast: -7,
      saturation: 5,
      brightness: 10,
      fade: 11,
      shadowTint: [12, 4, 14],
      highlightTint: [14, 8, 12],
      bloomBoost: 20,
    },
  },
  {
    id: "velvet_matte",
    name: "Velvet Matte",
    category: "Tự Nhiên",
    swatch: ["#78716c", "#d6d3d1"],
    grade: {
      rGain: 1.01,
      gGain: 1.0,
      bGain: 0.98,
      contrast: 8,
      saturation: -14,
      brightness: 0,
      fade: 16,
      shadowTint: [6, 4, 6],
      highlightTint: [8, 6, 4],
    },
  },
  {
    id: "golden_hour",
    name: "Nắng Chiều",
    category: "Tự Nhiên",
    swatch: ["#fb923c", "#fde047"],
    grade: {
      rGain: 1.1,
      gGain: 1.02,
      bGain: 0.88,
      contrast: 7,
      saturation: 16,
      brightness: 4,
      fade: 4,
      shadowTint: [14, 5, 0],
      highlightTint: [20, 12, 0],
    },
  },
  {
    id: "fuji_classic",
    name: "Phim Cổ Điển",
    category: "Phim & CCD",
    swatch: ["#34d399", "#93c5fd"],
    grade: {
      rGain: 0.97,
      gGain: 1.04,
      bGain: 1.02,
      contrast: 9,
      saturation: 8,
      brightness: 2,
      fade: 9,
      shadowTint: [0, 10, 10],
      highlightTint: [10, 8, 2],
    },
  },
  {
    id: "kodak_portra",
    name: "Phim Nắng Ấm",
    category: "Phim & CCD",
    swatch: ["#f59e0b", "#d6b99c"],
    grade: {
      rGain: 1.05,
      gGain: 1.02,
      bGain: 0.95,
      contrast: 4,
      saturation: 6,
      brightness: 5,
      fade: 10,
      shadowTint: [8, 6, 4],
      highlightTint: [14, 10, 4],
    },
  },
  {
    id: "retro_ccd",
    name: "CCD 2004",
    category: "Phim & CCD",
    swatch: ["#60a5fa", "#fbbf24"],
    grade: {
      rGain: 0.96,
      gGain: 1.03,
      bGain: 1.08,
      contrast: 12,
      saturation: 12,
      brightness: 3,
      fade: 6,
      shadowTint: [0, 10, 18],
      highlightTint: [14, 12, 4],
      bloomBoost: 10,
    },
  },
  {
    id: "y2k_dream",
    name: "Y2K Dream",
    category: "Tỏa Sáng",
    swatch: ["#f472b6", "#38bdf8"],
    grade: {
      rGain: 1.05,
      gGain: 0.99,
      bGain: 1.09,
      contrast: 3,
      saturation: 14,
      brightness: 7,
      fade: 9,
      shadowTint: [10, 4, 18],
      highlightTint: [14, 8, 16],
      bloomBoost: 24,
    },
  },
  {
    id: "night_clear",
    name: "Đêm Trong Nét",
    category: "Đêm Phố",
    swatch: ["#38bdf8", "#1e293b"],
    grade: {
      rGain: 0.98,
      gGain: 1.02,
      bGain: 1.06,
      contrast: 10,
      saturation: 8,
      brightness: 6,
      fade: 3,
      shadowTint: [0, 6, 14],
      highlightTint: [10, 8, 4],
    },
  },
  {
    id: "city_amber",
    name: "Sài Gòn Đêm",
    category: "Đêm Phố",
    swatch: ["#f97316", "#0f766e"],
    grade: {
      rGain: 1.07,
      gGain: 1.0,
      bGain: 0.93,
      contrast: 14,
      saturation: 14,
      brightness: 1,
      fade: 5,
      shadowTint: [0, 12, 14],
      highlightTint: [20, 10, 0],
    },
  },
  {
    id: "polaroid_warm",
    name: "Ảnh Lấy Liền Ấm",
    category: "Phim & CCD",
    swatch: ["#eab308", "#a8a29e"],
    grade: {
      rGain: 1.06,
      gGain: 1.02,
      bGain: 0.92,
      contrast: -3,
      saturation: -6,
      brightness: 4,
      fade: 16,
      shadowTint: [12, 10, 4],
      highlightTint: [16, 12, 4],
    },
  },
  {
    id: "matcha_film",
    name: "Matcha Film",
    category: "Tự Nhiên",
    swatch: ["#84cc16", "#d9f99d"],
    grade: {
      rGain: 0.98,
      gGain: 1.05,
      bGain: 0.95,
      contrast: 3,
      saturation: 4,
      brightness: 3,
      fade: 10,
      shadowTint: [4, 12, 4],
      highlightTint: [10, 12, 4],
    },
  },
  {
    id: "mono_leica",
    name: "Đơn Sắc Nghệ Thuật",
    category: "Đêm Phố",
    swatch: ["#e4e4e7", "#18181b"],
    grade: {
      rGain: 1,
      gGain: 1,
      bGain: 1,
      contrast: 22,
      saturation: -100,
      brightness: 2,
      fade: 6,
      shadowTint: [2, 2, 4],
      highlightTint: [4, 4, 2],
    },
  },
];

export const BEAUTY_QUICK_RECIPES: BeautyQuickRecipe[] = [
  {
    id: "korean_glass",
    name: "Da Mịn Hàn Quốc",
    subtitle: "Mịn da, sáng trong, má hồng nhẹ",
    patch: {
      skinSmooth: 62,
      skinBright: 28,
      rosyGlow: 20,
      blemishSoft: 45,
      eyeSharp: 44,
      clarity: 16,
      bloom: 18,
      filterId: "seoul_dew",
      filterStrength: 72,
    },
  },
  {
    id: "b52_peach",
    name: "Đào Ngọt Tỏa Sáng",
    subtitle: "Tông đào rạng rỡ & ánh sáng dịu",
    patch: {
      skinSmooth: 56,
      skinBright: 24,
      rosyGlow: 30,
      blemishSoft: 38,
      eyeSharp: 38,
      warmth: 6,
      bloom: 22,
      filterId: "peach_milk",
      filterStrength: 78,
    },
  },
  {
    id: "ultra_4k",
    name: "Siêu Nét 4K HD",
    subtitle: "Tăng độ phân giải 2×, sắc nét chi tiết",
    patch: {
      superResScale: 2,
      skinSmooth: 34,
      blemishSoft: 26,
      eyeSharp: 68,
      clarity: 42,
      denoise: 28,
      contrast: 10,
      filterId: "fuji_classic",
      filterStrength: 45,
    },
  },
  {
    id: "night_clean",
    name: "Đêm Sạch Nhiễu",
    subtitle: "Khử hạt tối, giữ da tự nhiên",
    patch: {
      denoise: 62,
      skinSmooth: 44,
      skinBright: 22,
      shadows: 26,
      highlights: -14,
      eyeSharp: 52,
      clarity: 28,
      filterId: "night_clear",
      filterStrength: 65,
    },
  },
  {
    id: "ccd_locket",
    name: "CCD Retro 2004",
    subtitle: "Chất máy ảnh số & dấu ngày phim",
    patch: {
      skinSmooth: 32,
      eyeSharp: 35,
      grain: 22,
      bloom: 24,
      filterId: "retro_ccd",
      filterStrength: 80,
      effectOverlay: "filmdate",
      frameStyle: "locket",
    },
  },
  {
    id: "natural_clean",
    name: "Trong Veo Tự Nhiên",
    subtitle: "Chỉnh nhẹ giữ trọn đường nét thật",
    patch: {
      skinSmooth: 28,
      skinBright: 12,
      rosyGlow: 10,
      blemishSoft: 24,
      eyeSharp: 34,
      clarity: 14,
      bloom: 6,
      filterId: "original",
      filterStrength: 0,
      effectOverlay: "none",
      frameStyle: "none",
    },
  },
];

export function getFilterById(id: string): FilterPreset {
  return FILTER_PRESETS.find((f) => f.id === id) ?? FILTER_PRESETS[0];
}
