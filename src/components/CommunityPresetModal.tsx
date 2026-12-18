import React, { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import {
  Check,
  Clock,
  Flame,
  Heart,
  Loader2,
  LogIn,
  Plus,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { BeautyConfig } from "../types/studio";
import {
  type CommunityPreset,
  communityPresetToPatch,
  deleteCommunityPreset,
  fetchLikedPresetIds,
  listCommunityPresets,
  publishCommunityPreset,
  toggleCommunityPresetLike,
} from "../lib/communityPresetService";
import { ART_STYLE_PRESETS, getFilterById } from "../lib/filters";

interface CommunityPresetModalProps {
  open: boolean;
  onClose: () => void;
  currentConfig: BeautyConfig;
  firebaseUser: User | null;
  authorDisplayName: string;
  isAdmin: boolean;
  onApplyPreset: (patch: Partial<BeautyConfig>, name: string) => void;
  onRequireLogin: () => void;
}

export const CommunityPresetModal: React.FC<CommunityPresetModalProps> = ({
  open,
  onClose,
  currentConfig,
  firebaseUser,
  authorDisplayName,
  isAdmin,
  onApplyPreset,
  onRequireLogin,
}) => {
  const [tab, setTab] = useState<"explore" | "publish">("explore");
  const [sortBy, setSortBy] = useState<"trending" | "newest">("trending");
  const [presets, setPresets] = useState<CommunityPreset[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [likingId, setLikingId] = useState<string | null>(null);
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Publish form state
  const [recipeName, setRecipeName] = useState("");
  const [recipeDesc, setRecipeDesc] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishSuccess, setPublishSuccess] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    listCommunityPresets(36)
      .then(async (items) => {
        if (cancelled) return;
        setPresets(items);
        if (firebaseUser?.uid && items.length > 0) {
          const liked = await fetchLikedPresetIds(
            items.map((p) => p.id),
            firebaseUser.uid
          );
          if (!cancelled) setLikedIds(liked);
        }
      })
      .catch(() => {
        if (!cancelled) setErrorMsg("Chưa thể tải kho công thức cộng đồng lúc này.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, firebaseUser?.uid]);

  const sortedPresets = useMemo(() => {
    const copy = [...presets];
    if (sortBy === "newest") {
      copy.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
    } else {
      copy.sort((a, b) => b.likesCount - a.likesCount);
    }
    return copy;
  }, [presets, sortBy]);

  if (!open) return null;

  const activeFilter = getFilterById(currentConfig.filterId);
  const activeArt = ART_STYLE_PRESETS.find((a) => a.id === currentConfig.artStyle);

  const handleToggleLike = async (preset: CommunityPreset) => {
    if (!firebaseUser) {
      onRequireLogin();
      return;
    }
    if (likingId === preset.id) return;
    setLikingId(preset.id);
    setErrorMsg(null);
    const currentlyLiked = likedIds.has(preset.id);
    try {
      const res = await toggleCommunityPresetLike({
        preset,
        userUid: firebaseUser.uid,
        currentlyLiked,
      });
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (res.liked) next.add(preset.id);
        else next.delete(preset.id);
        return next;
      });
      setPresets((prev) =>
        prev.map((p) => (p.id === preset.id ? { ...p, likesCount: res.likesCount } : p))
      );
    } catch {
      setErrorMsg("Không thể cập nhật lượt thích. Vui lòng thử lại.");
    } finally {
      setLikingId(null);
    }
  };

  const handleDelete = async (presetId: string) => {
    try {
      await deleteCommunityPreset(presetId);
      setPresets((prev) => prev.filter((p) => p.id !== presetId));
    } catch {
      setErrorMsg("Không thể xóa công thức này.");
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      onRequireLogin();
      return;
    }
    if (!recipeName.trim()) return;
    setPublishing(true);
    setErrorMsg(null);
    try {
      const created = await publishCommunityPreset({
        name: recipeName,
        description: recipeDesc,
        authorUid: firebaseUser.uid,
        authorName: authorDisplayName || firebaseUser.displayName || "Thành viên LumaSnap",
        config: currentConfig,
      });
      setPresets((prev) => [created, ...prev]);
      setRecipeName("");
      setRecipeDesc("");
      setPublishSuccess(true);
      setTimeout(() => {
        setPublishSuccess(false);
        setTab("explore");
        setSortBy("newest");
      }, 900);
    } catch {
      setErrorMsg("Không thể đăng công thức. Hãy đảm bảo bạn đã đăng nhập Google.");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl border border-white/10 bg-[#0e0e13] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 text-white shadow-lg shadow-rose-500/20">
              <Users className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm sm:text-base font-bold text-white">
                Kho Công Thức Màu Cộng Đồng
              </h2>
              <p className="truncate text-[11px] text-zinc-400">
                Áp 1 chạm công thức đẹp từ thành viên LumaSnap hoặc chia sẻ tone màu của bạn
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white transition"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs & Sort */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/30 px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab("explore")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                tab === "explore"
                  ? "bg-white text-zinc-950 shadow-sm"
                  : "bg-white/5 text-zinc-300 hover:bg-white/10"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Khám phá ({presets.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("publish")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                tab === "publish"
                  ? "bg-rose-500 text-white shadow-sm shadow-rose-500/25"
                  : "bg-white/5 text-zinc-300 hover:bg-white/10"
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              Đăng công thức hiện tại
            </button>
          </div>

          {tab === "explore" && (
            <div className="flex items-center gap-1 rounded-xl bg-white/[0.04] p-1">
              <button
                type="button"
                onClick={() => setSortBy("trending")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  sortBy === "trending" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Flame className="h-3 w-3 text-amber-400" />
                Yêu thích
              </button>
              <button
                type="button"
                onClick={() => setSortBy("newest")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  sortBy === "newest" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Clock className="h-3 w-3 text-sky-400" />
                Mới nhất
              </button>
            </div>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {errorMsg && (
            <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {tab === "explore" ? (
            loading ? (
              <div className="flex flex-col items-center justify-center py-14 text-zinc-400">
                <Loader2 className="h-6 w-6 animate-spin text-rose-400" />
                <p className="mt-2.5 text-xs">Đang tải kho công thức từ cộng đồng...</p>
              </div>
            ) : sortedPresets.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
                <Sparkles className="mx-auto h-7 w-7 text-rose-400" />
                <p className="mt-2.5 text-sm font-semibold text-white">
                  Chưa có công thức cộng đồng nào
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Hãy là người đầu tiên chia sẻ tone màu tâm đắc của bạn lên kho công thức!
                </p>
                <button
                  type="button"
                  onClick={() => setTab("publish")}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Chia sẻ công thức đầu tiên
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sortedPresets.map((preset) => {
                  const isLiked = likedIds.has(preset.id);
                  const canDelete =
                    isAdmin || (Boolean(firebaseUser?.uid) && firebaseUser?.uid === preset.authorUid);
                  const isApplied = appliedId === preset.id;
                  const fInfo = getFilterById(preset.filterId);

                  return (
                    <div
                      key={preset.id}
                      className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 hover:border-white/20 transition"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="h-10 w-10 shrink-0 rounded-xl border border-white/15 shadow-inner"
                              style={{
                                background: `linear-gradient(135deg, ${preset.swatchStart}, ${preset.swatchEnd})`,
                              }}
                            />
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-bold text-white">
                                {preset.name}
                              </h3>
                              <p className="truncate text-[11px] text-zinc-400">
                                bởi <span className="text-zinc-200">{preset.authorName}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleLike(preset)}
                              disabled={likingId === preset.id}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                                isLiked
                                  ? "bg-rose-500/20 text-rose-300 border border-rose-500/35"
                                  : "bg-white/5 text-zinc-300 hover:bg-white/10"
                              }`}
                            >
                              <Heart
                                className={`h-3.5 w-3.5 ${isLiked ? "fill-rose-400 text-rose-400" : ""}`}
                              />
                              {preset.likesCount}
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(preset.id)}
                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300 transition"
                                title="Xóa công thức"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {preset.description && (
                          <p className="mt-2 line-clamp-2 text-xs text-zinc-300">
                            {preset.description}
                          </p>
                        )}

                        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] text-zinc-400">
                          <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-zinc-200">
                            Màu: {fInfo.name} {preset.filterStrength}%
                          </span>
                          <span className="rounded-md bg-white/[0.06] px-2 py-0.5">
                            Mịn {preset.skinSmooth}
                          </span>
                          <span className="rounded-md bg-white/[0.06] px-2 py-0.5">
                            Sáng {preset.skinBright}
                          </span>
                          {preset.artStyle !== "none" && (
                            <span className="rounded-md bg-violet-500/20 px-2 py-0.5 text-violet-200">
                              {ART_STYLE_PRESETS.find((a) => a.id === preset.artStyle)?.name}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onApplyPreset(communityPresetToPatch(preset), preset.name);
                          setAppliedId(preset.id);
                          setTimeout(() => {
                            onClose();
                          }, 350);
                        }}
                        className={`mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                          isApplied
                            ? "bg-emerald-500 text-white"
                            : "bg-white text-zinc-950 hover:bg-zinc-200"
                        }`}
                      >
                        {isApplied ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Đã áp lên ảnh!
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            Áp công thức ngay
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          ) : !firebaseUser ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-10 text-center">
              <LogIn className="mx-auto h-7 w-7 text-rose-400" />
              <h3 className="mt-3 text-sm font-bold text-white">
                Đăng nhập thành viên để chia sẻ công thức
              </h3>
              <p className="mt-1 text-xs text-zinc-400">
                Công thức của bạn sẽ được lưu trữ trên máy chủ và hiển thị cùng tên tác giả.
              </p>
              <button
                type="button"
                onClick={onRequireLogin}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400 transition"
              >
                <LogIn className="h-3.5 w-3.5" />
                Đăng nhập Thành Viên
              </button>
            </div>
          ) : (
            <form onSubmit={handlePublish} className="space-y-4">
              {/* Current Config Snapshot Preview */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <div className="flex items-center gap-3">
                  <span
                    className="h-11 w-11 shrink-0 rounded-xl border border-white/15"
                    style={{
                      background: `linear-gradient(135deg, ${activeFilter.swatch[0]}, ${activeFilter.swatch[1]})`,
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white">
                      Thông số đang chỉnh trên ảnh hiện tại
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      Bộ lọc: {activeFilter.name} ({currentConfig.filterStrength}%) · Mịn da{" "}
                      {currentConfig.skinSmooth} · Sáng {currentConfig.skinBright} · Má hồng{" "}
                      {currentConfig.rosyGlow} · Tỏa sáng {currentConfig.bloom}
                      {activeArt && activeArt.id !== "none" ? ` · ${activeArt.name}` : ""}
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                  Tên công thức màu *
                </label>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={recipeName}
                  onChange={(e) => setRecipeName(e.target.value)}
                  placeholder="Ví dụ: Nắng Chiều Đà Lạt, Da Sứ Hồng Nhẹ..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-rose-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                  Mô tả ngắn (gợi ý chụp ảnh phù hợp)
                </label>
                <textarea
                  rows={2}
                  maxLength={140}
                  value={recipeDesc}
                  onChange={(e) => setRecipeDesc(e.target.value)}
                  placeholder="Hợp ảnh chân dung quán cà phê ánh sáng tự nhiên, da mịn không bị bệt..."
                  className="w-full resize-none rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-rose-400"
                />
              </div>

              <button
                type="submit"
                disabled={publishing || !recipeName.trim()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-500/25 hover:brightness-110 disabled:opacity-50 transition"
              >
                {publishing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang đăng lên cộng đồng...
                  </>
                ) : publishSuccess ? (
                  <>
                    <Check className="h-4 w-4" />
                    Đã chia sẻ thành công!
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Đăng công thức lên Cộng Đồng
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
