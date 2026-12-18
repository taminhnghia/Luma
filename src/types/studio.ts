export type StudioTab = "editor" | "camera" | "quote" | "setlog" | "video";

export type EditorToolGroup = "beauty" | "reshape" | "cutout" | "retouch" | "filters";

export type EffectOverlayType = "none" | "sunleak" | "bokeh" | "sparkle" | "filmdate" | "ccd";

export type FrameStyleType = "none" | "locket" | "polaroid" | "film35" | "minimal";

export type SuperResScale = 1 | 2 | 4;

export type LipToneId = "rose" | "peach" | "terracotta" | "cherry" | "berry" | "coral";

export type RelightDirection = "none" | "left" | "right" | "front" | "sunset";

export type RetouchBrushMode = "none" | "heal" | "brighten" | "erase";

export interface RetouchStroke {
  id: string;
  mode: Exclude<RetouchBrushMode, "none">;
  /** Normalized coordinates (0..1) relative to image dimensions */
  x: number;
  y: number;
  /** Normalized radius relative to min(width, height) */
  radius: number;
  strength: number; // 0.3..1
}

export interface ReshapePoints {
  faceCenterX: number; // 0..1
  faceCenterY: number; // 0..1
  eyeLeftX: number;    // 0..1
  eyeRightX: number;   // 0..1
  eyeY: number;        // 0..1
  noseY: number;       // 0..1
  mouthY: number;      // 0..1
  jawY: number;        // 0..1
  legStartY: number;   // 0..1
}

export interface ReshapeConfig {
  vLineJaw: number;    // 0..100
  noseSlim: number;    // 0..100
  eyeEnlarge: number;  // 0..100
  lipPlump: number;    // 0..100
  legStretch: number;  // 0..100
  points: ReshapePoints;
}

export type BackdropStyleId =
  | "none"
  | "transparent"
  | "studio_dark"
  | "studio_cream"
  | "sunset_glow"
  | "ocean_breeze"
  | "neon_city"
  | "dreamy_blur"
  | "custom";

export type CutoutEffectId =
  | "none"
  | "sticker_white"
  | "neon_rim"
  | "drop_shadow"
  | "halo_glow"
  | "duotone_bg";

export interface CutoutRefineStroke {
  id: string;
  keep: boolean; // true = keep subject, false = remove to backdrop
  x: number;     // 0..1
  y: number;     // 0..1
  radius: number; // normalized radius
}

export interface CutoutConfig {
  enabled: boolean;
  backdropId: BackdropStyleId;
  effect: CutoutEffectId;
  customBackdropUrl: string;
  edgeFeather: number;       // 0..100
  threshold: number;         // 20..80
  subjectLightMatch: number; // 0..100
  refineStrokes: CutoutRefineStroke[];
}

export interface BeautyConfig {
  // Core Skin & Face Retouch
  skinSmooth: number;     // 0..100
  skinBright: number;     // 0..100
  rosyGlow: number;       // 0..100
  blemishSoft: number;    // 0..100
  eyeSharp: number;       // 0..100
  slimFace: number;       // 0..60

  // Multi-point Face & Body Reshape
  reshape: ReshapeConfig;

  // Smart Cutout & Backdrop Replacement
  cutout: CutoutConfig;

  // Virtual Makeup & Portrait Studio
  lipTint: number;          // 0..100
  lipTone: LipToneId;
  teethWhiten: number;      // 0..100
  portraitBokeh: number;    // 0..100 optical background depth blur
  bokehFocusX: number;      // 0..1
  bokehFocusY: number;      // 0..1
  relightMode: RelightDirection;
  relightIntensity: number; // 0..100
  retouchStrokes: RetouchStroke[];

  // Super-Resolution & Clarity
  superResScale: SuperResScale; // 1 | 2 | 4
  denoise: number;              // 0..100
  clarity: number;              // 0..100

  // Light & Color
  exposure: number;       // -50..50
  contrast: number;       // -50..50
  highlights: number;     // -50..50
  shadows: number;        // -50..50
  warmth: number;         // -50..50
  saturation: number;     // -50..50
  vibrance: number;       // -50..50

  // Atmosphere & Film
  bloom: number;          // 0..100
  grain: number;          // 0..100
  vignette: number;       // 0..100

  // Filters & Overlays
  filterId: string;
  filterStrength: number; // 0..100
  effectOverlay: EffectOverlayType;
  frameStyle: FrameStyleType;
  captionOverlay: string;
}

export interface PersonalPreset {
  id: string;
  name: string;
  createdAt: number;
  swatch: [string, string];
  patch: Partial<BeautyConfig>;
}

export interface FilterGrade {
  rGain: number;
  gGain: number;
  bGain: number;
  contrast: number;    // -30..30
  saturation: number;  // -100..50
  brightness: number;  // -25..25
  fade: number;        // 0..35 black lift
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  bloomBoost?: number;
}

export interface FilterPreset {
  id: string;
  name: string;
  category: "Tự Nhiên" | "Hàn Quốc" | "Tỏa Sáng" | "Phim & CCD" | "Đêm Phố";
  swatch: [string, string];
  grade: FilterGrade;
}

export interface BeautyQuickRecipe {
  id: string;
  name: string;
  subtitle: string;
  patch: Partial<BeautyConfig>;
}

export type AudienceScope = "close" | "friends" | "private";

export interface SetlogEntry {
  id: string;
  imageDataUrl: string;
  thumbDataUrl: string;
  createdAt: number;
  caption: string;
  mood: string;
  locationLabel: string;
  audience: AudienceScope;
  filterName: string;
  reactions: Record<string, number>;
  favorite: boolean;
  width: number;
  height: number;
  upscaled: SuperResScale;
}

export type VideoAspectRatio = "9:16" | "4:5" | "1:1" | "16:9";
export type VideoResolution = "1080p" | "2k";
export type VideoMotionStyle =
  | "beforeAfter"
  | "kenburns"
  | "parallax"
  | "beatFlash"
  | "bokehDream"
  | "polaroidDrop"
  | "slideshow";
export type VideoAudioTrack = "none" | "lofi" | "sparkle" | "pulse";

export interface VideoExportConfig {
  aspectRatio: VideoAspectRatio;
  resolution: VideoResolution;
  fps: 30 | 60;
  durationSec: 4 | 6 | 8 | 10;
  motionStyle: VideoMotionStyle;
  audioTrack: VideoAudioTrack;
  captionText: string;
  showDateStamp: boolean;
  bitrateMbps: number;
}

export type QuoteTemplateId =
  | "editorial"
  | "glass"
  | "paper"
  | "minimal"
  | "split"
  | "cinema";

export type QuoteFontStyle = "display" | "serif" | "clean";
export type QuoteTextAlign = "left" | "center" | "right";
export type QuoteColorTheme = "white" | "cream" | "gold" | "ink";

export interface QuoteCardConfig {
  quoteText: string;
  author: string;
  kickerTag: string;
  template: QuoteTemplateId;
  aspectRatio: VideoAspectRatio;
  fontStyle: QuoteFontStyle;
  textAlign: QuoteTextAlign;
  colorTheme: QuoteColorTheme;
  fontScale: number;        // 75..135
  bgBlur: number;           // 0..24
  bgDim: number;            // 0..85
  bgWarmth: number;         // -30..30
  showQuoteMark: boolean;
  showDate: boolean;
  depthTextBehind: boolean; // Subject pops in front of quote text
  depthSensitivity: number; // 25..75
}

export interface AiQuoteSuggestion {
  text: string;
  author: string;
  tag: string;
}

export interface AiAnalyzeResponse {
  summaryVi: string;
  recipeNameVi: string;
  moodVi: string;
  captionsVi: string[];
  adjustments: Partial<BeautyConfig>;
}

export interface SampleAsset {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  mood: string;
  location: string;
  caption: string;
  aspect: "3:4" | "1:1";
}
