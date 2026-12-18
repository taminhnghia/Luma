import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import type { ArtStyleId, BeautyConfig } from "../types/studio";
import { getFilterById } from "./filters";
import { OperationType, db, handleFirestoreError } from "./firebase";

export interface CommunityPreset {
  id: string;
  name: string;
  description: string;
  authorUid: string;
  authorName: string;
  swatchStart: string;
  swatchEnd: string;
  filterId: string;
  filterStrength: number;
  skinSmooth: number;
  skinBright: number;
  rosyGlow: number;
  bloom: number;
  exposure: number;
  contrast: number;
  warmth: number;
  saturation: number;
  artStyle: ArtStyleId;
  likesCount: number;
  published: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

const VALID_ART_STYLES: ArtStyleId[] = [
  "none",
  "anime_ink",
  "watercolor",
  "pencil_sketch",
  "oil_paint",
  "pop_art",
];

function clampInt(v: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeHex(val: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(val) ? val : fallback;
}

function makePresetId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `cp_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, "");
}

function normalizeCommunityPreset(id: string, d: Record<string, unknown>): CommunityPreset {
  const rawArt = String(d.artStyle ?? "none") as ArtStyleId;
  return {
    id,
    name: String(d.name ?? "Công thức màu"),
    description: String(d.description ?? ""),
    authorUid: String(d.authorUid ?? ""),
    authorName: String(d.authorName ?? "Thành viên LumaSnap"),
    swatchStart: sanitizeHex(String(d.swatchStart ?? "#f43f5e"), "#f43f5e"),
    swatchEnd: sanitizeHex(String(d.swatchEnd ?? "#f59e0b"), "#f59e0b"),
    filterId: String(d.filterId ?? "seoul_dew"),
    filterStrength: clampInt(Number(d.filterStrength ?? 65), 0, 100),
    skinSmooth: clampInt(Number(d.skinSmooth ?? 35), 0, 100),
    skinBright: clampInt(Number(d.skinBright ?? 16), 0, 100),
    rosyGlow: clampInt(Number(d.rosyGlow ?? 14), 0, 100),
    bloom: clampInt(Number(d.bloom ?? 12), 0, 100),
    exposure: clampInt(Number(d.exposure ?? 0), -50, 50),
    contrast: clampInt(Number(d.contrast ?? 0), -50, 50),
    warmth: clampInt(Number(d.warmth ?? 0), -50, 50),
    saturation: clampInt(Number(d.saturation ?? 0), -50, 50),
    artStyle: VALID_ART_STYLES.includes(rawArt) ? rawArt : "none",
    likesCount: Math.max(0, Math.round(Number(d.likesCount ?? 0))),
    published: Boolean(d.published ?? true),
    createdAt: (d.createdAt as Timestamp) ?? null,
    updatedAt: (d.updatedAt as Timestamp) ?? null,
  };
}

export async function listCommunityPresets(maxItems = 30): Promise<CommunityPreset[]> {
  try {
    const q = query(
      collection(db, "community_presets"),
      where("published", "==", true),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) =>
        normalizeCommunityPreset(docSnap.id, docSnap.data() as Record<string, unknown>)
      )
      .sort((a, b) => {
        const likesDiff = b.likesCount - a.likesCount;
        if (likesDiff !== 0) return likesDiff;
        return (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0);
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "community_presets");
  }
}

export async function fetchLikedPresetIds(
  presetIds: string[],
  userUid: string
): Promise<Set<string>> {
  const liked = new Set<string>();
  if (!userUid || presetIds.length === 0) return liked;

  await Promise.all(
    presetIds.slice(0, 30).map(async (presetId) => {
      try {
        const ref = doc(db, "community_presets", presetId, "likes", userUid);
        const snap = await getDoc(ref);
        if (snap.exists()) liked.add(presetId);
      } catch {
        // Ignore individual like check error cleanly
      }
    })
  );
  return liked;
}

export async function publishCommunityPreset(params: {
  name: string;
  description: string;
  authorUid: string;
  authorName: string;
  config: BeautyConfig;
}): Promise<CommunityPreset> {
  const id = makePresetId();
  const path = `community_presets/${id}`;
  const filter = getFilterById(params.config.filterId);
  const safeArt: ArtStyleId = VALID_ART_STYLES.includes(params.config.artStyle)
    ? params.config.artStyle
    : "none";

  const cleanName = params.name.trim().slice(0, 48) || "Công Thức Studio";
  const cleanDesc = params.description.trim().slice(0, 140);
  const cleanAuthor = params.authorName.trim().slice(0, 60) || "Thành viên";
  const safeFilterId = (filter?.id || "seoul_dew").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);

  const payload = {
    id,
    name: cleanName,
    description: cleanDesc,
    authorUid: params.authorUid,
    authorName: cleanAuthor,
    swatchStart: sanitizeHex(filter?.swatch?.[0] ?? "#f43f5e", "#f43f5e"),
    swatchEnd: sanitizeHex(filter?.swatch?.[1] ?? "#f59e0b", "#f59e0b"),
    filterId: safeFilterId,
    filterStrength: clampInt(params.config.filterStrength, 0, 100),
    skinSmooth: clampInt(params.config.skinSmooth, 0, 100),
    skinBright: clampInt(params.config.skinBright, 0, 100),
    rosyGlow: clampInt(params.config.rosyGlow, 0, 100),
    bloom: clampInt(params.config.bloom, 0, 100),
    exposure: clampInt(params.config.exposure, -50, 50),
    contrast: clampInt(params.config.contrast, -50, 50),
    warmth: clampInt(params.config.warmth, -50, 50),
    saturation: clampInt(params.config.saturation, -50, 50),
    artStyle: safeArt,
    likesCount: 0,
    published: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "community_presets", id), payload);
    return {
      ...payload,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleCommunityPresetLike(params: {
  preset: CommunityPreset;
  userUid: string;
  currentlyLiked: boolean;
}): Promise<{ liked: boolean; likesCount: number }> {
  const { preset, userUid, currentlyLiked } = params;
  const presetRef = doc(db, "community_presets", preset.id);
  const likeRef = doc(db, "community_presets", preset.id, "likes", userUid);
  const path = `community_presets/${preset.id}/likes/${userUid}`;

  try {
    // Re-read current counter to guarantee exact +1 / -1 rule integrity
    const freshSnap = await getDoc(presetRef);
    const currentCount = freshSnap.exists()
      ? Math.max(0, Math.round(Number(freshSnap.data().likesCount ?? preset.likesCount)))
      : preset.likesCount;

    const batch = writeBatch(db);
    if (currentlyLiked) {
      const nextCount = Math.max(0, currentCount - 1);
      batch.delete(likeRef);
      batch.update(presetRef, {
        likesCount: nextCount,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return { liked: false, likesCount: nextCount };
    } else {
      const nextCount = currentCount + 1;
      batch.set(likeRef, {
        uid: userUid,
        presetId: preset.id,
        createdAt: serverTimestamp(),
      });
      batch.update(presetRef, {
        likesCount: nextCount,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return { liked: true, likesCount: nextCount };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCommunityPreset(presetId: string): Promise<void> {
  const path = `community_presets/${presetId}`;
  try {
    await deleteDoc(doc(db, "community_presets", presetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function communityPresetToPatch(preset: CommunityPreset): Partial<BeautyConfig> {
  return {
    filterId: preset.filterId,
    filterStrength: preset.filterStrength,
    skinSmooth: preset.skinSmooth,
    skinBright: preset.skinBright,
    rosyGlow: preset.rosyGlow,
    bloom: preset.bloom,
    exposure: preset.exposure,
    contrast: preset.contrast,
    warmth: preset.warmth,
    saturation: preset.saturation,
    artStyle: preset.artStyle,
    artStyleStrength: preset.artStyle !== "none" ? 75 : 0,
  };
}
