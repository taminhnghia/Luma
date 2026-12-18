import React, { useCallback, useEffect, useRef, useState } from "react";
import { BookHeart, Camera, Film, ImagePlus, Quote, SlidersHorizontal } from "lucide-react";
import LocketCameraView from "./components/LocketCameraView";
import PhotoEditorStudio from "./components/PhotoEditorStudio";
import QuoteCardStudio from "./components/QuoteCardStudio";
import SetlogFeedView from "./components/SetlogFeedView";
import VideoReelStudio from "./components/VideoReelStudio";
import { DEFAULT_BEAUTY_CONFIG, SAMPLE_ASSETS } from "./lib/filters";
import { deleteSetlogEntry, loadSetlogEntries, saveSetlogEntry } from "./lib/setlogDb";
import type { AudienceScope, BeautyConfig, SetlogEntry, StudioTab, SuperResScale } from "./types/studio";

const NAV_ITEMS: Array<{ id: StudioTab; label: string; mobileLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "editor", label: "Chỉnh Ảnh", mobileLabel: "Chỉnh Ảnh", icon: SlidersHorizontal },
  { id: "camera", label: "Camera", mobileLabel: "Camera", icon: Camera },
  { id: "quote", label: "Thẻ Quote", mobileLabel: "Quote", icon: Quote },
  { id: "setlog", label: "Nhật Ký", mobileLabel: "Nhật Ký", icon: BookHeart },
  { id: "video", label: "Xuất Video", mobileLabel: "Video", icon: Film },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>("editor");
  const [sourceImageUrl, setSourceImageUrl] = useState<string>(SAMPLE_ASSETS[0].url);
  const [beautyConfig, setBeautyConfig] = useState<BeautyConfig>({ ...DEFAULT_BEAUTY_CONFIG });
  const [setlogEntries, setSetlogEntries] = useState<SetlogEntry[]>([]);
  const [slideshowSelection, setSlideshowSelection] = useState<SetlogEntry[] | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const headerUploadRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  useEffect(() => {
    loadSetlogEntries().then((items) => setSetlogEntries(items));
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleHeaderUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSourceImageUrl(reader.result);
        setSlideshowSelection(null);
        setActiveTab("editor");
        notify("Đã mở ảnh mới trong xưởng làm đẹp.");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSaveEntry = async (payload: {
    imageDataUrl: string;
    thumbDataUrl: string;
    caption: string;
    mood: string;
    locationLabel?: string;
    audience?: AudienceScope;
    filterName: string;
    width: number;
    height: number;
    upscaled: SuperResScale;
  }) => {
    const entry: SetlogEntry = {
      id: `moment_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      imageDataUrl: payload.imageDataUrl,
      thumbDataUrl: payload.thumbDataUrl,
      createdAt: Date.now(),
      caption: payload.caption,
      mood: payload.mood,
      locationLabel: payload.locationLabel || "Sài Gòn",
      audience: payload.audience || "close",
      filterName: payload.filterName,
      reactions: { "❤️": 1 },
      favorite: false,
      width: payload.width,
      height: payload.height,
      upscaled: payload.upscaled,
    };
    await saveSetlogEntry(entry);
    setSetlogEntries((prev) => [entry, ...prev]);
  };

  const handleReactEntry = async (id: string, emoji: string) => {
    let updated: SetlogEntry | null = null;
    setSetlogEntries((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        updated = {
          ...item,
          reactions: {
            ...item.reactions,
            [emoji]: (item.reactions[emoji] ?? 0) + 1,
          },
        };
        return updated;
      })
    );
    if (updated) {
      await saveSetlogEntry(updated);
    }
  };

  const handleToggleFavorite = async (id: string) => {
    let updated: SetlogEntry | null = null;
    setSetlogEntries((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        updated = { ...item, favorite: !item.favorite };
        return updated;
      })
    );
    if (updated) {
      await saveSetlogEntry(updated);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    await deleteSetlogEntry(id);
    setSetlogEntries((prev) => prev.filter((item) => item.id !== id));
    notify("Đã xóa khoảnh khắc khỏi Nhật ký ảnh.");
  };

  const handleOpenEntryInEditor = (entry: SetlogEntry) => {
    setSourceImageUrl(entry.imageDataUrl);
    setBeautyConfig((prev) => ({
      ...prev,
      captionOverlay: entry.caption,
    }));
    setSlideshowSelection(null);
    setActiveTab("editor");
  };

  const handleOpenCameraPhotoInEditor = (imageUrl: string, patch?: Partial<BeautyConfig>) => {
    setSourceImageUrl(imageUrl);
    setBeautyConfig((prev) => ({
      ...prev,
      ...patch,
    }));
    setSlideshowSelection(null);
    setActiveTab("editor");
  };

  const handleCreateRecapReel = (chosen: SetlogEntry[]) => {
    setSlideshowSelection(chosen);
    if (chosen[0]) {
      setSourceImageUrl(chosen[0].imageDataUrl);
    }
    setActiveTab("video");
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar (Compact 48px on mobile, 64px on desktop) */}
      <header className="sticky top-0 z-30 h-[48px] lg:h-16 bg-[#09090b]/95 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-[1440px] mx-auto h-full px-3.5 lg:px-6 flex items-center justify-between gap-6 lg:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("editor")}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-zinc-200 transition-colors"
          >
            LumaSnap Studio
          </button>

          {/* Zone 2: 4 Clean Single-Line Navigation Links (Desktop) */}
          <nav className="hidden lg:flex items-center gap-7" aria-label="Điều hướng chính">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === "video") setSlideshowSelection(null);
                    setActiveTab(item.id);
                  }}
                  className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active ? "text-white" : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-rose-500 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <input
              ref={headerUploadRef}
              type="file"
              accept="image/*"
              onChange={handleHeaderUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => headerUploadRef.current?.click()}
              className="min-h-[38px] lg:min-h-[40px] px-3.5 lg:px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <ImagePlus className="w-4 h-4" />
              <span>Tải Ảnh Lên</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace (Edge-to-edge zero-scroll on mobile for Editor & Quote) */}
      <main
        className={
          activeTab === "editor" || activeTab === "quote"
            ? "flex-1 w-full max-w-[1440px] mx-auto p-0 pb-[56px] lg:px-6 lg:py-6"
            : "flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 pt-3 pb-20 lg:py-6"
        }
      >
        {activeTab === "editor" && (
          <PhotoEditorStudio
            sourceImageUrl={sourceImageUrl}
            config={beautyConfig}
            onChangeConfig={setBeautyConfig}
            onSelectSourceImage={(url, meta) => {
              setSourceImageUrl(url);
              if (meta?.caption !== undefined) {
                setBeautyConfig((prev) => ({ ...prev, captionOverlay: "" }));
              }
            }}
            onSaveToSetlog={async (payload) => {
              await handleSaveEntry(payload);
            }}
            onSendBatchToVideo={(batchItems) => {
              const tempEntries: SetlogEntry[] = batchItems.map((b, idx) => ({
                id: `batch_${Date.now()}_${idx}`,
                imageDataUrl: b.imageDataUrl,
                thumbDataUrl: b.thumbDataUrl,
                createdAt: Date.now() - idx * 1000,
                caption: b.caption,
                mood: "Hàng loạt",
                locationLabel: "LumaSnap",
                audience: "close",
                filterName: b.filterName,
                reactions: {},
                favorite: false,
                width: 1080,
                height: 1350,
                upscaled: 1,
              }));
              setSlideshowSelection(tempEntries);
              if (tempEntries[0]) setSourceImageUrl(tempEntries[0].imageDataUrl);
              setActiveTab("video");
              notify(`Đã đưa ${tempEntries.length} ảnh vào Video Recap 60fps.`);
            }}
            onOpenQuoteStudio={() => setActiveTab("quote")}
            onOpenVideoStudio={() => {
              setSlideshowSelection(null);
              setActiveTab("video");
            }}
            onNotify={notify}
          />
        )}

        {activeTab === "camera" && (
          <LocketCameraView
            onSendToSetlog={async (payload) => {
              await handleSaveEntry(payload);
              setActiveTab("setlog");
            }}
            onOpenInEditor={handleOpenCameraPhotoInEditor}
            onNotify={notify}
          />
        )}

        {activeTab === "quote" && (
          <QuoteCardStudio
            editorImageUrl={sourceImageUrl}
            editorBeautyConfig={beautyConfig}
            onSaveToJournal={async (payload) => {
              await handleSaveEntry(payload);
            }}
            onSendToVideo={(quoteDataUrl, caption) => {
              setSourceImageUrl(quoteDataUrl);
              setBeautyConfig((prev) => ({
                ...prev,
                skinSmooth: 0,
                filterId: "original",
                filterStrength: 0,
                captionOverlay: caption,
              }));
              setSlideshowSelection(null);
              setActiveTab("video");
            }}
            onNotify={notify}
          />
        )}

        {activeTab === "setlog" && (
          <SetlogFeedView
            entries={setlogEntries}
            onReact={handleReactEntry}
            onToggleFavorite={handleToggleFavorite}
            onDelete={handleDeleteEntry}
            onEditEntry={handleOpenEntryInEditor}
            onOpenCamera={() => setActiveTab("camera")}
            onCreateRecapReel={handleCreateRecapReel}
          />
        )}

        {activeTab === "video" && (
          <VideoReelStudio
            sourceImageUrl={sourceImageUrl}
            beautyConfig={beautyConfig}
            setlogEntries={setlogEntries}
            initialSlideshowEntries={slideshowSelection}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (56px tall + safe-area -> combined mobile sticky <= 13%) */}
      <nav
        aria-label="Điều hướng di động"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0d0d10]/95 backdrop-blur-md border-t border-zinc-800/80 pb-safe"
      >
        <div className="grid grid-cols-5 h-[56px] items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === "video") setSlideshowSelection(null);
                  setActiveTab(item.id);
                }}
                className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? "text-rose-500" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Floating Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-zinc-900/95 border border-zinc-700/80 text-xs sm:text-sm font-medium text-zinc-100 shadow-2xl shadow-black/60 whitespace-nowrap max-w-[90vw] truncate"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
