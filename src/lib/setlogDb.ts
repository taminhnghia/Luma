import type { SetlogEntry } from "../types/studio";
import { SAMPLE_ASSETS } from "./filters";

const DB_NAME = "lumasnap_setlog_db";
const DB_VERSION = 1;
const STORE_NAME = "entries";
const SEED_FLAG_KEY = "lumasnap_seeded_v1";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Không thể mở bộ nhớ Nhật ký ảnh."));
  });
}

function createInitialSeedEntries(): SetlogEntry[] {
  const now = Date.now();
  const hour = 3600_000;
  const offsets = [hour * 0.4, hour * 3.5, hour * 9, hour * 26, hour * 52];
  const filterNames = ["Seoul Dew", "Nắng Chiều", "Creamy Latte", "Đêm Trong Nét", "Phim Nắng Ấm"];
  const reactionSeeds: Array<Record<string, number>> = [
    { "❤️": 14, "✨": 6, "😍": 4 },
    { "🔥": 11, "❤️": 9, "✨": 3 },
    { "❤️": 8, "☕": 5, "✨": 2 },
    { "🔥": 19, "✨": 7, "❤️": 12 },
    { "✨": 10, "❤️": 15, "🌅": 4 },
  ];

  return SAMPLE_ASSETS.map((asset, idx) => ({
    id: `seed_${asset.id}`,
    imageDataUrl: asset.url,
    thumbDataUrl: asset.url,
    createdAt: now - offsets[idx],
    caption: asset.caption,
    mood: asset.mood,
    locationLabel: asset.location,
    audience: idx % 2 === 0 ? "close" : "friends",
    filterName: filterNames[idx],
    reactions: reactionSeeds[idx],
    favorite: idx === 0 || idx === 3,
    width: asset.aspect === "1:1" ? 1024 : 960,
    height: asset.aspect === "1:1" ? 1024 : 1280,
    upscaled: idx === 0 ? 2 : 1,
  }));
}

export async function loadSetlogEntries(): Promise<SetlogEntry[]> {
  try {
    const db = await openDb();
    const existing = await new Promise<SetlogEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as SetlogEntry[]) || []);
      req.onerror = () => reject(req.error);
    });

    if (existing.length === 0 && !localStorage.getItem(SEED_FLAG_KEY)) {
      const seeds = createInitialSeedEntries();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const item of seeds) {
        store.put(item);
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      localStorage.setItem(SEED_FLAG_KEY, "1");
      return seeds.sort((a, b) => b.createdAt - a.createdAt);
    }

    return existing.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return createInitialSeedEntries();
  }
}

export async function saveSetlogEntry(entry: SetlogEntry): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Không thể lưu khoảnh khắc."));
  });
}

export async function deleteSetlogEntry(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Không thể xóa khoảnh khắc."));
  });
}

export function formatRelativeTimeVi(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Vừa xong";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} phút trước`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} giờ trước`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Hôm qua";
  if (days < 7) return `${days} ngày trước`;
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}
