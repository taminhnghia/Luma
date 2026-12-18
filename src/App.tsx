import React, { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  Bell,
  BookHeart,
  Camera,
  Film,
  Quote,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import AccountAdminModal from "./components/AccountAdminModal";
import CollagePhotoboothModal, { type CollageLayoutId } from "./components/CollagePhotoboothModal";
import { CommunityPresetModal } from "./components/CommunityPresetModal";
import CreativeStudioModal, { type CreativeModeId } from "./components/CreativeStudioModal";
import LocketCameraView from "./components/LocketCameraView";
import PhotoEditorStudio from "./components/PhotoEditorStudio";
import QuoteCardStudio from "./components/QuoteCardStudio";
import SetlogFeedView from "./components/SetlogFeedView";
import ToolHubModal, { type QuickToolAction } from "./components/ToolHubModal";
import VideoReelStudio, { type VideoStudioMode } from "./components/VideoReelStudio";
import {
  listPublishedAnnouncements,
  listPublishedCmsPresets,
  listPublishedCmsQuotes,
  syncOrRegisterMemberProfile,
  type CmsAnnouncement,
  type CmsPreset,
  type CmsQuote,
  type MemberAccount,
} from "./lib/cmsService";
import { DEFAULT_BEAUTY_CONFIG, SAMPLE_ASSETS } from "./lib/filters";
import { auth } from "./lib/firebase";
import { deleteSetlogEntry, loadSetlogEntries, saveSetlogEntry } from "./lib/setlogDb";
import type {
  AudienceScope,
  BeautyConfig,
  CameraProMode,
  EditorToolGroup,
  SetlogEntry,
  StudioTab,
  SuperResScale,
  VideoMotionStyle,
} from "./types/studio";

const NAV_ITEMS: Array<{
  id: StudioTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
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

  // Firebase Auth, Member Profile & Admin CMS Live Content
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [memberProfile, setMemberProfile] = useState<MemberAccount | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);

  const [cmsPresets, setCmsPresets] = useState<CmsPreset[]>([]);
  const [cmsQuotes, setCmsQuotes] = useState<CmsQuote[]>([]);
  const [cmsAnnouncements, setCmsAnnouncements] = useState<CmsAnnouncement[]>([]);
  const [dismissedNoticeId, setDismissedNoticeId] = useState<string | null>(null);

  // Quick Tool Hub, Photobooth/Collage, Creative Studio, Camera Pro Mode & Video Motion routing
  const [toolHubOpen, setToolHubOpen] = useState<boolean>(false);
  const [communityModalOpen, setCommunityModalOpen] = useState<boolean>(false);
  const [collageOpen, setCollageOpen] = useState<boolean>(false);
  const [collageLayout, setCollageLayout] = useState<CollageLayoutId>("photobooth_4");
  const [photoboothBurstPhotos, setPhotoboothBurstPhotos] = useState<string[] | null>(null);
  const [creativeOpen, setCreativeOpen] = useState<boolean>(false);
  const [creativeMode, setCreativeMode] = useState<CreativeModeId>("id_photo");
  const [cameraMode, setCameraMode] = useState<CameraProMode>("standard");
  const [videoInitialMotion, setVideoInitialMotion] = useState<VideoMotionStyle | null>(null);
  const [videoStudioMode, setVideoStudioMode] = useState<VideoStudioMode>("photo_reel");
  const [uploadedCameraVideoUrl, setUploadedCameraVideoUrl] = useState<string | null>(null);
  const [editorRequestedGroup, setEditorRequestedGroup] = useState<{
    group: EditorToolGroup;
    control?: string;
    nonce: number;
  } | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const refreshPublicCms = useCallback(async () => {
    const [presets, quotes, notices] = await Promise.all([
      listPublishedCmsPresets(),
      listPublishedCmsQuotes(),
      listPublishedAnnouncements(),
    ]);
    setCmsPresets(presets);
    setCmsQuotes(quotes);
    setCmsAnnouncements(notices);
  }, []);

  useEffect(() => {
    loadSetlogEntries().then((items) => setSetlogEntries(items));
    void refreshPublicCms();
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [refreshPublicCms]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setMemberProfile(null);
        setIsAdmin(false);
        setAuthLoading(false);
        return;
      }
      setAuthLoading(true);
      try {
        const res = await syncOrRegisterMemberProfile(user);
        setMemberProfile(res.profile);
        setIsAdmin(res.isAdmin);
        if (res.isNewMember) {
          notify(`Chào mừng thành viên mới ${res.profile.displayName}!`);
        }
      } catch {
        setMemberProfile(null);
        setIsAdmin(false);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, [notify]);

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
    setVideoInitialMotion(null);
    if (chosen[0]) {
      setSourceImageUrl(chosen[0].imageDataUrl);
    }
    setActiveTab("video");
  };

  const handleSelectQuickTool = (action: QuickToolAction) => {
    switch (action) {
      case "photobooth_4":
        setPhotoboothBurstPhotos(null);
        setCollageLayout("photobooth_4");
        setCollageOpen(true);
        break;
      case "cam_4cut":
        setCameraMode("photobooth");
        setActiveTab("camera");
        notify("Đã bật Chụp Liên Hoàn 4-Cut Tự Động.");
        break;
      case "monthly_recap":
        setPhotoboothBurstPhotos(null);
        setCollageLayout("monthly_recap");
        setCollageOpen(true);
        break;
      case "collage_grid":
        setPhotoboothBurstPhotos(null);
        setCollageLayout("grid_2x2");
        setCollageOpen(true);
        break;
      case "id_photo":
        setCreativeMode("id_photo");
        setCreativeOpen(true);
        break;
      case "fan_merch":
        setCreativeMode("fan_merch");
        setCreativeOpen(true);
        break;
      case "hole_punch":
        setCreativeMode("hole_punch");
        setCreativeOpen(true);
        break;
      case "editorial_templates":
        setCreativeMode("editorial_templates");
        setCreativeOpen(true);
        break;
      case "community_presets":
        setCommunityModalOpen(true);
        break;
      case "hsl_curve":
        setActiveTab("editor");
        setEditorRequestedGroup({ group: "filters", control: "hslCurve", nonce: Date.now() });
        notify("Đã mở HSL 8 kênh màu & Đường cong ánh sáng.");
        break;
      case "art_style":
        setActiveTab("editor");
        setEditorRequestedGroup({ group: "filters", control: "artStyle", nonce: Date.now() });
        notify("Đã mở Biến Hình Nghệ Thuật 1-Chạm.");
        break;
      case "crop_rotate":
        setActiveTab("editor");
        setEditorRequestedGroup({ group: "retouch", control: "crop", nonce: Date.now() });
        notify("Đã mở Cắt Cúp, Xoay Nghiêng & Phối Cảnh.");
        break;
      case "watermark_exif":
        setActiveTab("editor");
        setEditorRequestedGroup({ group: "retouch", control: "watermark", nonce: Date.now() });
        notify("Đã mở Khung Ký Tên & Thông Số EXIF.");
        break;
      case "makeup_studio":
        setActiveTab("editor");
        setEditorRequestedGroup({ group: "beauty", control: "makeup", nonce: Date.now() });
        notify("Đã mở Studio Trang Điểm AI toàn diện.");
        break;
      case "sky_studio":
        setActiveTab("editor");
        setEditorRequestedGroup({ group: "filters", control: "sky", nonce: Date.now() });
        notify("Đã mở Studio Đổi Bầu Trời & Tia Nắng.");
        break;
      case "sticker_doodle":
        setActiveTab("editor");
        setEditorRequestedGroup({ group: "retouch", control: "stickers", nonce: Date.now() });
        notify("Đã mở Sticker 3D, Chữ Nghệ Thuật & Cọ vẽ Neon.");
        break;
      case "hair_salon":
        setActiveTab("editor");
        setEditorRequestedGroup({ group: "beauty", control: "hair", nonce: Date.now() });
        notify("Đã mở Salon Nhuộm Tóc AI.");
        break;
      case "scan_restore":
        setActiveTab("editor");
        setBeautyConfig((prev) => ({
          ...prev,
          superResScale: 4,
          denoise: 48,
          clarity: 46,
          eyeSharp: 58,
          contrast: 14,
          skinSmooth: 22,
        }));
        setEditorRequestedGroup({ group: "retouch", control: "superres", nonce: Date.now() });
        notify("Đã kích hoạt Quét & Phục hồi Siêu Nét 4K!");
        break;
      case "cam_standard":
        setCameraMode("standard");
        setActiveTab("camera");
        break;
      case "cam_glow":
        setCameraMode("glow");
        setActiveTab("camera");
        break;
      case "cam_film":
        setCameraMode("film");
        setActiveTab("camera");
        break;
      case "cam_timestamp":
        setCameraMode("timestamp");
        setActiveTab("camera");
        break;
      case "cutout_png":
        setActiveTab("editor");
        setBeautyConfig((prev) => ({
          ...prev,
          cutout: {
            ...(prev.cutout ?? DEFAULT_BEAUTY_CONFIG.cutout),
            enabled: true,
            backdropId: "transparent",
          },
        }));
        setEditorRequestedGroup({ group: "cutout", nonce: Date.now() });
        notify("Đã bật Tách Nền PNG Trong Suốt bằng AI.");
        break;
      case "superres_4k":
        setActiveTab("editor");
        setBeautyConfig((prev) => ({
          ...prev,
          superResScale: 4,
          clarity: Math.max(prev.clarity, 36),
          eyeSharp: Math.max(prev.eyeSharp, 52),
        }));
        setEditorRequestedGroup({ group: "retouch", control: "superres", nonce: Date.now() });
        notify("Đã bật Tăng Nét 4K UHD.");
        break;
      case "reshape_face":
        setActiveTab("editor");
        setEditorRequestedGroup({ group: "reshape", nonce: Date.now() });
        break;
      case "quote_depth":
        setActiveTab("quote");
        break;
      case "video_zoom":
        setSlideshowSelection(null);
        setVideoStudioMode("photo_reel");
        setVideoInitialMotion("infiniteZoom");
        setActiveTab("video");
        notify("Đã mở Infinite Zoom 60fps.");
        break;
      case "video_beauty":
        setSlideshowSelection(null);
        setVideoStudioMode("video_beauty");
        setActiveTab("video");
        notify("Đã mở Studio Làm Đẹp & Xóa Phông Video 60fps.");
        break;
    }
  };

  const activeNotice = cmsAnnouncements.find((n) => n.id !== dismissedNoticeId) ?? null;

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar (44px mobile portrait, 42px mobile landscape, 60px desktop) */}
      <header className="sticky top-0 z-30 h-[44px] landscape:max-lg:h-[42px] lg:h-[60px] bg-[#09090b]/95 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-[1440px] mx-auto h-full px-3 lg:px-6 flex items-center justify-between gap-2 lg:gap-8">
          {/* Zone 1: Brand Emblem + Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("editor")}
            className="flex items-center gap-2 font-display text-sm sm:text-base lg:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-zinc-200 transition-colors"
          >
            <img
              src="/logo.jpg"
              alt="LumaSnap Studio"
              className="w-6 h-6 lg:w-8 lg:h-8 rounded-lg object-cover ring-1 ring-white/15 shrink-0"
            />
            <span className="landscape:max-md:hidden">LumaSnap Studio</span>
          </button>

          {/* Zone 2: Single-Line Navigation Links (Desktop + Mobile Landscape to reclaim vertical space!) */}
          <nav
            className="hidden landscape:flex lg:flex items-center gap-1 sm:gap-2 lg:gap-7"
            aria-label="Điều hướng chính"
          >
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
                  className={`relative px-2 py-1 lg:px-0 lg:py-1.5 rounded-lg lg:rounded-none text-xs lg:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? "text-white bg-zinc-800/80 lg:bg-transparent"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 lg:hidden shrink-0" />
                  <span>{item.mobileLabel}</span>
                  {active && (
                    <span className="hidden lg:block absolute inset-x-0 -bottom-[17px] h-[2px] bg-rose-500 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Clean Member Account / Admin CMS Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className={`h-[32px] lg:h-[38px] px-2.5 lg:px-3.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                isAdmin
                  ? "bg-rose-500 hover:bg-rose-400 text-white"
                  : firebaseUser
                  ? "bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100"
                  : "bg-rose-500 hover:bg-rose-400 text-white"
              }`}
            >
              {isAdmin ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                  <span>Admin CMS</span>
                </>
              ) : firebaseUser ? (
                <>
                  <img
                    src={memberProfile?.photoURL || "/avatar.jpg"}
                    alt={memberProfile?.displayName || "Thành viên"}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover ring-1 ring-white/20 shrink-0"
                  />
                  <span className="max-w-[84px] truncate">
                    {memberProfile?.displayName || "Thành viên"}
                  </span>
                </>
              ) : (
                <>
                  <img
                    src="/avatar.jpg"
                    alt=""
                    className="w-5 h-5 rounded-full object-cover ring-1 ring-white/30 shrink-0"
                  />
                  <span>Thành Viên</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Optional Dismissible 1-Line CMS Studio Announcement Banner */}
      {activeNotice && (
        <div className="bg-rose-500/12 border-b border-rose-500/25 px-3.5 py-1.5 text-xs text-rose-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <p className="truncate">
              <span className="font-semibold text-white">{activeNotice.title}:</span>{" "}
              {activeNotice.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDismissedNoticeId(activeNotice.id)}
            aria-label="Ẩn thông báo"
            className="text-rose-300 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Studio Workspace (Edge-to-edge zero-scroll on mobile portrait & landscape for Editor & Quote) */}
      <main
        className={
          activeTab === "editor" || activeTab === "quote"
            ? "flex-1 w-full max-w-[1440px] mx-auto p-0 pb-[48px] landscape:max-lg:pb-0 lg:px-5 lg:py-4"
            : "flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 pt-3 pb-16 landscape:max-lg:pb-4 lg:py-6"
        }
      >
        {activeTab === "editor" && (
          <PhotoEditorStudio
            sourceImageUrl={sourceImageUrl}
            config={beautyConfig}
            cmsPresets={cmsPresets}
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
            requestedGroup={editorRequestedGroup}
            onOpenToolHub={() => setToolHubOpen(true)}
            onOpenCommunityPresets={() => setCommunityModalOpen(true)}
            onQuickTool={handleSelectQuickTool}
            onOpenQuoteStudio={() => setActiveTab("quote")}
            onOpenVideoStudio={() => {
              setSlideshowSelection(null);
              setVideoInitialMotion(null);
              setActiveTab("video");
            }}
            onNotify={notify}
          />
        )}

        {activeTab === "camera" && (
          <LocketCameraView
            initialMode={cameraMode}
            onOpenPhotobooth={(shots) => {
              setPhotoboothBurstPhotos(shots && shots.length > 0 ? shots : null);
              setCollageLayout("photobooth_4");
              setCollageOpen(true);
            }}
            onSendVideoToStudio={(videoUrl) => {
              setUploadedCameraVideoUrl(videoUrl);
              setVideoStudioMode("video_beauty");
              setActiveTab("video");
              notify("Đã chuyển video sang Xưởng Làm Đẹp & Bokeh 60fps.");
            }}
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
            cmsQuotes={cmsQuotes}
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
              setVideoStudioMode("photo_reel");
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
            initialMotionStyle={videoInitialMotion}
            initialUploadedVideoUrl={uploadedCameraVideoUrl}
            initialStudioMode={videoStudioMode}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile Portrait Fixed Thumb-Zone Bottom Tab Bar (48px tall; automatically hidden in Landscape to free photo viewport!) */}
      <nav
        aria-label="Điều hướng di động"
        className="lg:hidden landscape:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0d0d10]/95 backdrop-blur-md border-t border-zinc-800/80 pb-safe"
      >
        <div className="grid grid-cols-5 h-[48px] items-center">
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
                className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? "text-rose-500" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Member Account & Admin CMS Modal */}
      <AccountAdminModal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        firebaseUser={firebaseUser}
        memberProfile={memberProfile}
        isAdmin={isAdmin}
        authLoading={authLoading}
        onProfileUpdated={setMemberProfile}
        onCmsChanged={() => {
          void refreshPublicCms();
        }}
        onNotify={notify}
      />

      {/* Quick Studio Tool Hub Drawer */}
      <ToolHubModal
        open={toolHubOpen}
        onClose={() => setToolHubOpen(false)}
        onSelectTool={handleSelectQuickTool}
      />

      {/* Photobooth 4-Cut, Smart Grid Collage & Monthly Recap Calendar Studio */}
      <CollagePhotoboothModal
        open={collageOpen}
        initialLayout={collageLayout}
        initialPhotos={photoboothBurstPhotos}
        editorImageUrl={sourceImageUrl}
        setlogEntries={setlogEntries}
        onClose={() => setCollageOpen(false)}
        onSaveToJournal={async (payload) => {
          await handleSaveEntry(payload);
        }}
        onNotify={notify}
      />

      {/* ID Photo Pro, Fan Merch (Keychain/Photocard/Magazine) & Hole Punch Studio */}
      <CreativeStudioModal
        open={creativeOpen}
        initialMode={creativeMode}
        sourceImageUrl={sourceImageUrl}
        onClose={() => setCreativeOpen(false)}
        onSaveToJournal={async (payload) => {
          await handleSaveEntry(payload);
        }}
        onApplyToEditor={(url) => {
          setSourceImageUrl(url);
          setActiveTab("editor");
        }}
        onNotify={notify}
      />

      {/* Community Color Recipe Hub (Firebase) */}
      <CommunityPresetModal
        open={communityModalOpen}
        onClose={() => setCommunityModalOpen(false)}
        currentConfig={beautyConfig}
        firebaseUser={firebaseUser}
        authorDisplayName={memberProfile?.displayName || firebaseUser?.displayName || "Thành viên"}
        isAdmin={isAdmin}
        onApplyPreset={(patch, name) => {
          setBeautyConfig((prev) => ({ ...prev, ...patch }));
          setActiveTab("editor");
          notify(`Đã áp công thức cộng đồng "${name}"!`);
        }}
        onRequireLogin={() => {
          setCommunityModalOpen(false);
          setAccountModalOpen(true);
        }}
      />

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
