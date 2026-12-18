import React, { useMemo, useState } from "react";
import {
  Camera,
  Check,
  Download,
  Film,
  Heart,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import { formatRelativeTimeVi } from "../lib/setlogDb";
import { triggerFileDownload } from "../lib/videoExporter";
import type { SetlogEntry } from "../types/studio";

interface SetlogFeedViewProps {
  entries: SetlogEntry[];
  onReact: (id: string, emoji: string) => void;
  onToggleFavorite: (id: string) => void;
  onDelete: (id: string) => void;
  onEditEntry: (entry: SetlogEntry) => void;
  onOpenCamera: () => void;
  onCreateRecapReel: (selectedEntries: SetlogEntry[]) => void;
}

const REACTION_EMOJIS = ["❤️", "🔥", "✨", "😍", "🥺"];

function getAudienceLabel(scope: SetlogEntry["audience"]): string {
  if (scope === "close") return "Bạn thân";
  if (scope === "friends") return "Tất cả bạn bè";
  return "Chỉ mình tôi";
}

export default function SetlogFeedView({
  entries,
  onReact,
  onToggleFavorite,
  onDelete,
  onEditEntry,
  onOpenCamera,
  onCreateRecapReel,
}: SetlogFeedViewProps) {
  const [activeMood, setActiveMood] = useState<string>("Tất cả");
  const [lightboxEntryId, setLightboxEntryId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const moods = useMemo(() => {
    const uniq = Array.from(new Set(entries.map((e) => e.mood).filter(Boolean)));
    return ["Tất cả", "Yêu thích", ...uniq];
  }, [entries]);

  const filtered = useMemo(() => {
    if (activeMood === "Tất cả") return entries;
    if (activeMood === "Yêu thích") return entries.filter((e) => e.favorite);
    return entries.filter((e) => e.mood === activeMood);
  }, [entries, activeMood]);

  const featuredEntry = entries[0] ?? null;
  const lightboxEntry = useMemo(
    () => entries.find((e) => e.id === lightboxEntryId) ?? null,
    [entries, lightboxEntryId]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id].slice(-6)
    );
  };

  const handleBuildRecap = () => {
    const chosen = entries.filter((e) => selectedIds.includes(e.id));
    if (chosen.length === 0) return;
    setSelectMode(false);
    setSelectedIds([]);
    onCreateRecapReel(chosen);
  };

  return (
    <div className="space-y-8">
      {/* TOP SECTION: Locket Live Widget Spotlight + Quick Setlog Summary */}
      {featuredEntry ? (
        <section className="grid grid-cols-1 lg:grid-cols-[420px_minmax(0,1fr)] gap-6 items-stretch">
          {/* Locket Squircle Live Widget Card */}
          <div className="w-full max-w-[420px] mx-auto lg:mx-0 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="font-semibold text-zinc-200">Khoảnh Khắc Mới Nhất</span>
              <span>
                {formatRelativeTimeVi(featuredEntry.createdAt)} · {getAudienceLabel(featuredEntry.audience)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setLightboxEntryId(featuredEntry.id)}
              className="group relative aspect-square w-full rounded-[34px] overflow-hidden border border-zinc-800 bg-[#111115] shadow-2xl shadow-black/50 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <img
                src={featuredEntry.imageDataUrl}
                alt={featuredEntry.caption}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-5 pt-14">
                <p className="text-sm sm:text-base font-semibold text-white leading-snug">
                  {featuredEntry.caption}
                </p>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-zinc-300">
                  <span>{featuredEntry.locationLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredEntry.filterName}</span>
                  {featuredEntry.upscaled > 1 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-nums text-rose-300">{featuredEntry.upscaled}× HD</span>
                    </>
                  )}
                </div>
              </div>
            </button>

            {/* Instant Locket Emoji Reactions */}
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1.5">
                {REACTION_EMOJIS.map((emoji) => {
                  const count = featuredEntry.reactions[emoji] ?? 0;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => onReact(featuredEntry.id, emoji)}
                      className="min-h-[40px] px-2.5 rounded-xl bg-[#141418] hover:bg-zinc-800 border border-zinc-800/80 text-sm flex items-center gap-1.5 active:scale-95 transition-transform"
                    >
                      <span>{emoji}</span>
                      {count > 0 && (
                        <span className="text-xs font-mono-nums text-zinc-300">{count}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => onEditEntry(featuredEntry)}
                className="min-h-[40px] px-3 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 text-xs font-medium text-zinc-100 whitespace-nowrap shrink-0 transition-colors"
              >
                Chỉnh lại
              </button>
            </div>
          </div>

          {/* Right Panel: Setlog Journal Overview & Actions */}
          <div className="rounded-2xl bg-[#111115] border border-zinc-800/80 p-5 sm:p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight text-balance">
                Nhật Ký Khoảnh Khắc Cá Nhân
              </h1>
              <p className="text-sm text-zinc-400 leading-relaxed max-w-xl">
                Lưu trữ mọi khoảnh khắc đã chụp và retouch độ nét cao ngay trên thiết bị. Chọn nhiều khoảnh khắc để ghép ngay thành một video Recap 60fps cực mượt.
              </p>

              {/* Clean Unboxed Stats Row */}
              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-zinc-800/70">
                <div>
                  <div className="text-2xl font-display font-bold font-mono-nums text-white">
                    {entries.length}
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5">Khoảnh khắc đã lưu</div>
                </div>
                <div>
                  <div className="text-2xl font-display font-bold font-mono-nums text-white">
                    {entries.filter((e) => e.favorite).length}
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5">Ảnh yêu thích</div>
                </div>
                <div>
                  <div className="text-2xl font-display font-bold font-mono-nums text-white">
                    {entries.reduce(
                      (sum, item) =>
                        sum + Object.values(item.reactions).reduce((a, b) => a + b, 0),
                      0
                    )}
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5">Lượt thả cảm xúc</div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-zinc-800/70">
              <button
                type="button"
                onClick={onOpenCamera}
                className="min-h-[44px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                <span>Chụp Khoảnh Khắc Mới</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectMode) {
                    setSelectMode(false);
                    setSelectedIds([]);
                  } else {
                    setSelectMode(true);
                    setSelectedIds(entries.slice(0, 3).map((e) => e.id));
                  }
                }}
                className={`min-h-[44px] px-4 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${
                  selectMode
                    ? "bg-zinc-100 text-zinc-950"
                    : "bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                }`}
              >
                <Film className="w-4 h-4" />
                <span>{selectMode ? "Hủy chọn ghép Video" : "Ghép Video Recap"}</span>
              </button>

              {selectMode && selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleBuildRecap}
                  className="min-h-[44px] px-4 rounded-xl bg-rose-500/20 border border-rose-500 text-rose-200 text-sm font-semibold whitespace-nowrap transition-colors hover:bg-rose-500/30"
                >
                  Xuất Reel ({selectedIds.length} ảnh)
                </button>
              )}
            </div>
          </div>
        </section>
      ) : (
        <div className="rounded-2xl bg-[#111115] border border-zinc-800 p-10 text-center space-y-3">
          <p className="text-sm text-zinc-300">Nhật ký ảnh của bạn đang trống.</p>
          <button
            type="button"
            onClick={onOpenCamera}
            className="min-h-[44px] px-5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold transition-colors"
          >
            Chụp khoảnh khắc đầu tiên
          </button>
        </div>
      )}

      {/* TIMELINE FILTER & PHOTO GALLERY */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-zinc-100">
            Dòng Thời Gian Ảnh
          </h2>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {moods.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setActiveMood(m)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  activeMood === m
                    ? "bg-zinc-100 text-zinc-950"
                    : "bg-[#111115] text-zinc-400 border border-zinc-800/80 hover:text-zinc-200"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {filtered.map((entry) => {
            const isSelected = selectedIds.includes(entry.id);
            const totalReactions = Object.values(entry.reactions).reduce((a, b) => a + b, 0);
            return (
              <article
                key={entry.id}
                className={`group rounded-2xl bg-[#111115] border overflow-hidden transition-colors ${
                  isSelected
                    ? "border-rose-500 ring-1 ring-rose-500/40"
                    : "border-zinc-800/80 hover:border-zinc-700"
                }`}
              >
                <div
                  onClick={() =>
                    selectMode ? toggleSelect(entry.id) : setLightboxEntryId(entry.id)
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (selectMode) toggleSelect(entry.id);
                      else setLightboxEntryId(entry.id);
                    }
                  }}
                  className="relative aspect-[4/5] w-full overflow-hidden bg-zinc-900 cursor-pointer"
                >
                  <img
                    src={entry.thumbDataUrl || entry.imageDataUrl}
                    alt={entry.caption}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent p-3 pt-10">
                    <p className="text-xs font-medium text-white line-clamp-2 leading-snug">
                      {entry.caption}
                    </p>
                  </div>

                  {selectMode && (
                    <div
                      className={`absolute top-2.5 right-2.5 w-7 h-7 rounded-full border flex items-center justify-center transition-colors ${
                        isSelected
                          ? "bg-rose-500 border-rose-400 text-white"
                          : "bg-zinc-950/70 border-white/50 text-transparent"
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </div>
                  )}
                </div>

                {/* Clean unboxed metadata footer */}
                <div className="p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-zinc-300 truncate">{entry.mood}</div>
                    <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                      {formatRelativeTimeVi(entry.createdAt)} · {entry.filterName}
                      {totalReactions > 0 ? ` · ${totalReactions} ❤️` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(entry.id)}
                    className={`min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center transition-colors ${
                      entry.favorite
                        ? "text-rose-500 bg-rose-500/10"
                        : "text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/70"
                    }`}
                    aria-label={entry.favorite ? "Bỏ yêu thích" : "Đánh dấu yêu thích"}
                  >
                    <Heart className={`w-4 h-4 ${entry.favorite ? "fill-current" : ""}`} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* FULLSCREEN LIGHTBOX VIEWER */}
      {lightboxEntry && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxEntryId(null)}
        >
          <div
            className="w-full max-w-3xl rounded-3xl bg-[#111115] border border-zinc-800 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-100 truncate">
                  {lightboxEntry.caption}
                </div>
                <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                  <span>{formatRelativeTimeVi(lightboxEntry.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{lightboxEntry.locationLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{lightboxEntry.filterName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-nums">
                    {lightboxEntry.width} × {lightboxEntry.height}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxEntryId(null)}
                className="w-10 h-10 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center shrink-0"
                aria-label="Đóng xem ảnh"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#09090b] flex items-center justify-center max-h-[60vh] overflow-hidden p-3">
              <img
                src={lightboxEntry.imageDataUrl}
                alt={lightboxEntry.caption}
                referrerPolicy="no-referrer"
                className="max-h-[56vh] w-auto object-contain rounded-xl"
              />
            </div>

            <div className="px-5 py-4 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onReact(lightboxEntry.id, emoji)}
                    className="min-h-[40px] px-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-sm flex items-center gap-1"
                  >
                    <span>{emoji}</span>
                    {(lightboxEntry.reactions[emoji] ?? 0) > 0 && (
                      <span className="text-xs font-mono-nums text-zinc-300">
                        {lightboxEntry.reactions[emoji]}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onEditEntry(lightboxEntry);
                    setLightboxEntryId(null);
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Chỉnh Ảnh</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCreateRecapReel([lightboxEntry]);
                    setLightboxEntryId(null);
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-xs font-semibold text-white flex items-center gap-1.5"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Tạo Video</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerFileDownload(
                      lightboxEntry.imageDataUrl,
                      `lumasnap-setlog-${lightboxEntry.id}.jpg`
                    )
                  }
                  className="min-h-[42px] min-w-[42px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center"
                  aria-label="Tải ảnh xuống"
                >
                  <Download className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(lightboxEntry.id);
                    setLightboxEntryId(null);
                  }}
                  className="min-h-[42px] min-w-[42px] rounded-xl bg-zinc-900 hover:bg-red-500/20 text-zinc-400 hover:text-red-400 flex items-center justify-center"
                  aria-label="Xóa khỏi Nhật ký ảnh"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
