import type { BeautyConfig, PersonalPreset } from "../types/studio";
import { getFilterById } from "./filters";

const STORAGE_KEY = "lumasnap_personal_presets_v1";

const STARTER_PRESETS: PersonalPreset[] = [
  {
    id: "preset_studio_soft",
    name: "Studio Mịn Trong",
    createdAt: Date.now() - 86400_000 * 2,
    swatch: ["#fda4af", "#fbcfe8"],
    patch: {
      skinSmooth: 54,
      skinBright: 24,
      rosyGlow: 20,
      blemishSoft: 36,
      eyeSharp: 44,
      lipTint: 32,
      lipTone: "rose",
      teethWhiten: 26,
      portraitBokeh: 28,
      relightMode: "front",
      relightIntensity: 32,
      filterId: "seoul_dew",
      filterStrength: 64,
      bloom: 14,
    },
  },
  {
    id: "preset_golden_portrait",
    name: "Nắng Chiều Chân Dung",
    createdAt: Date.now() - 86400_000,
    swatch: ["#fb923c", "#fde047"],
    patch: {
      skinSmooth: 44,
      skinBright: 18,
      rosyGlow: 22,
      eyeSharp: 48,
      lipTint: 36,
      lipTone: "peach",
      relightMode: "sunset",
      relightIntensity: 42,
      warmth: 10,
      filterId: "golden_hour",
      filterStrength: 58,
      bloom: 18,
    },
  },
];

export function loadPersonalPresets(): PersonalPreset[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(STARTER_PRESETS));
      return STARTER_PRESETS;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return STARTER_PRESETS;
    return parsed as PersonalPreset[];
  } catch {
    return STARTER_PRESETS;
  }
}

export function extractReusableRecipe(config: BeautyConfig): Partial<BeautyConfig> {
  return {
    skinSmooth: config.skinSmooth,
    skinBright: config.skinBright,
    rosyGlow: config.rosyGlow,
    blemishSoft: config.blemishSoft,
    eyeSharp: config.eyeSharp,
    slimFace: config.slimFace,
    reshape: {
      ...config.reshape,
      points: { ...config.reshape.points },
    },
    cutout: {
      ...config.cutout,
      refineStrokes: [],
    },
    lipTint: config.lipTint,
    lipTone: config.lipTone,
    teethWhiten: config.teethWhiten,
    portraitBokeh: config.portraitBokeh,
    relightMode: config.relightMode,
    relightIntensity: config.relightIntensity,
    superResScale: config.superResScale,
    denoise: config.denoise,
    clarity: config.clarity,
    exposure: config.exposure,
    contrast: config.contrast,
    highlights: config.highlights,
    shadows: config.shadows,
    warmth: config.warmth,
    saturation: config.saturation,
    vibrance: config.vibrance,
    bloom: config.bloom,
    grain: config.grain,
    vignette: config.vignette,
    filterId: config.filterId,
    filterStrength: config.filterStrength,
    effectOverlay: config.effectOverlay,
    frameStyle: config.frameStyle,
  };
}

export function savePersonalPreset(name: string, config: BeautyConfig): PersonalPreset[] {
  const cleanName = name.trim().slice(0, 32) || "Công thức mới";
  const filter = getFilterById(config.filterId);
  const newPreset: PersonalPreset = {
    id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: cleanName,
    createdAt: Date.now(),
    swatch: filter.swatch,
    patch: extractReusableRecipe(config),
  };
  const next = [newPreset, ...loadPersonalPresets()].slice(0, 24);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors gracefully
  }
  return next;
}

export function deletePersonalPreset(id: string): PersonalPreset[] {
  const next = loadPersonalPresets().filter((p) => p.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
