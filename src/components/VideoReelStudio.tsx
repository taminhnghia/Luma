import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Music,
  Pause,
  Play,
  Share2,
  Sparkles,
  Upload,
  Video,
} from "lucide-react";
import { loadImageElement, renderBeautyCanvas } from "../lib/beautyEngine";
import { FILTER_PRESETS } from "../lib/filters";
import {
  exportSocialVideoReel,
  getVideoDimensions,
  pickBestVideoCodec,
  renderVideoReelFrame,
  shareOrDownloadBlob,
  triggerFileDownload,
  type ExportVideoResult,
  type VideoRenderSources,
} from "../lib/videoExporter";
import type {
  BeautyConfig,
  SetlogEntry,
  VideoAspectRatio,
  VideoAudioTrack,
  VideoExportConfig,
  VideoMotionStyle,
  VideoResolution,
} from "../types/studio";

export type VideoStudioMode = "photo_reel" | "video_beauty";

interface VideoReelStudioProps {
  sourceImageUrl: string;
  beautyConfig: BeautyConfig;
  setlogEntries: SetlogEntry[];
  initialSlideshowEntries?: SetlogEntry[] | null;
  initialMotionStyle?: VideoMotionStyle | null;
  initialUploadedVideoUrl?: string | null;
  initialStudioMode?: VideoStudioMode | null;
  onNotify: (msg: string) => void;
}

const MOTION_STYLES: Array<{ id: VideoMotionStyle; name: string; desc: string }> = [
  { id: "beforeAfter", name: "Trước / Sau Làm Đẹp", desc: "Lướt so sánh ảnh gốc & HD cực cuốn" },
  { id: "infiniteZoom", name: "Infinite Zoom", desc: "Zoom vô cực lồng khung siêu hút mắt" },
  { id: "kenburns", name: "Ken Burns Mượt", desc: "Zoom điện ảnh siêu êm chuẩn video dọc" },
  { id: "parallax", name: "Parallax Thở", desc: "Chuyển động nổi & hạt sáng lấp lánh" },
  { id: "beatFlash", name: "Beat Flash", desc: "Giật nhịp & chớp sáng theo beat" },
  { id: "bokehDream", name: "Bokeh Mơ Màng", desc: "Ánh đèn bokeh trôi lung linh dịu mắt" },
  { id: "polaroidDrop", name: "Thẻ Ảnh Nổi", desc: "Khung ảnh bo góc xoay nổi 3D" },
  { id: "slideshow", name: "Nhật Ký Recap", desc: "Chuyển cảnh mượt chuỗi ảnh nhật ký" },
];

const ASPECT_OPTIONS: Array<{ id: VideoAspectRatio; label: string; platform: string }> = [
  { id: "9:16", label: "9:16", platform: "Video Dọc / Story" },
  { id: "4:5", label: "4:5", platform: "Chân Dung" },
  { id: "1:1", label: "1:1", platform: "Khung Vuông" },
  { id: "16:9", label: "16:9", platform: "Màn Ảnh Rộng" },
];

const AUDIO_OPTIONS: Array<{ id: VideoAudioTrack; label: string }> = [
  { id: "lofi", label: "Lo-Fi Dịu" },
  { id: "sparkle", label: "Sparkle Nhẹ" },
  { id: "pulse", label: "Beat Nhịp" },
  { id: "none", label: "Tắt nhạc" },
];

function buildVideoBeautyFilter(filterId: string, skinSmooth: number, brightnessBias: number): string {
  const b = Math.max(0.7, Math.min(1.4, 1 + (skinSmooth / 100) * 0.08 + brightnessBias * 0.01));
  switch (filterId) {
    case "seoul_dew":
      return `brightness(${(b * 1.05).toFixed(2)}) contrast(0.96) saturate(1.08)`;
    case "peach_milk":
      return `brightness(${(b * 1.06).toFixed(2)}) sepia(0.14) saturate(1.16) hue-rotate(-6deg)`;
    case "tokyo_soft":
      return `brightness(${(b * 1.04).toFixed(2)}) contrast(0.94) saturate(0.92) hue-rotate(8deg)`;
    case "porcelain":
      return `brightness(${(b * 1.1).toFixed(2)}) contrast(0.95) saturate(0.94)`;
    case "honey_glow":
      return `brightness(${(b * 1.05).toFixed(2)}) sepia(0.22) saturate(1.22)`;
    case "creamy_latte":
      return `brightness(${(b * 1.03).toFixed(2)}) sepia(0.18) contrast(0.95) saturate(0.9)`;
    case "velvet_matte":
      return `brightness(${(b * 0.99).toFixed(2)}) contrast(1.08) saturate(0.84)`;
    default:
      return `brightness(${b.toFixed(2)})`;
  }
}

export default function VideoReelStudio({
  sourceImageUrl,
  beautyConfig,
  setlogEntries,
  initialSlideshowEntries,
  initialMotionStyle,
  initialUploadedVideoUrl,
  initialStudioMode,
  onNotify,
}: VideoReelStudioProps) {
  const [studioMode, setStudioMode] = useState<VideoStudioMode>(
    initialStudioMode || (initialUploadedVideoUrl ? "video_beauty" : "photo_reel")
  );
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(
    initialUploadedVideoUrl || null
  );
  const [videoSkinSmooth, setVideoSkinSmooth] = useState<number>(58);
  const [videoBokeh, setVideoBokeh] = useState<number>(38);
  const [videoBrightness, setVideoBrightness] = useState<number>(4);
  const [videoFilterId, setVideoFilterId] = useState<string>("seoul_dew");
  const [uploadedVideoReady, setUploadedVideoReady] = useState<boolean>(false);

  const [videoConfig, setVideoConfig] = useState<VideoExportConfig>({
    aspectRatio: "9:16",
    resolution: "1080p",
    fps: 60,
    durationSec: 6,
    motionStyle:
      initialMotionStyle ||
      (initialSlideshowEntries && initialSlideshowEntries.length > 1 ? "slideshow" : "beforeAfter"),
    audioTrack: "lofi",
    captionText: beautyConfig.captionOverlay || "",
    showDateStamp: true,
    bitrateMbps: 16,
  });

  const [sources, setSources] = useState<VideoRenderSources | null>(null);
  const [loadingSource, setLoadingSource] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);

  const [exporting, setExporting] = useState<boolean>(false);
  const [exportPct, setExportPct] = useState<number>(0);
  const [exportedResult, setExportedResult] = useState<ExportVideoResult | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const beautyVideoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceVideoElRef = useRef<HTMLVideoElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const codecInfo = useMemo(() => pickBestVideoCodec(), []);
  const dimsInfo = useMemo(
    () => getVideoDimensions(videoConfig.aspectRatio, videoConfig.resolution),
    [videoConfig.aspectRatio, videoConfig.resolution]
  );

  useEffect(() => {
    if (initialUploadedVideoUrl) {
      setUploadedVideoUrl(initialUploadedVideoUrl);
      setStudioMode("video_beauty");
    } else if (initialStudioMode) {
      setStudioMode(initialStudioMode);
    }
  }, [initialUploadedVideoUrl, initialStudioMode]);

  // Clean up object URL when replaced or unmounted
  useEffect(() => {
    return () => {
      if (exportedResult?.url) {
        URL.revokeObjectURL(exportedResult.url);
      }
    };
  }, [exportedResult]);

  // Switch to slideshow or requested motion style automatically
  useEffect(() => {
    if (initialMotionStyle) {
      setVideoConfig((prev) => ({
        ...prev,
        motionStyle: initialMotionStyle,
      }));
    } else if (initialSlideshowEntries && initialSlideshowEntries.length > 1) {
      setVideoConfig((prev) => ({
        ...prev,
        motionStyle: "slideshow",
        durationSec: initialSlideshowEntries.length >= 4 ? 8 : 6,
      }));
    }
  }, [initialSlideshowEntries, initialMotionStyle]);

  // Prepare crisp edited + original + optional slideshow canvases
  useEffect(() => {
    let active = true;
    setLoadingSource(true);

    async function prepare() {
      try {
        const primaryUrl =
          initialSlideshowEntries && initialSlideshowEntries.length === 1
            ? initialSlideshowEntries[0].imageDataUrl
            : sourceImageUrl;

        const srcImg = await loadImageElement(primaryUrl);
        if (!active) return;

        // Render high-res edited beauty canvas for crisp HD/2K video output
        const editedCanvas = renderBeautyCanvas(srcImg, beautyConfig, { mode: "export" });

        const originalCanvas = document.createElement("canvas");
        originalCanvas.width = editedCanvas.width;
        originalCanvas.height = editedCanvas.height;
        const oCtx = originalCanvas.getContext("2d")!;
        oCtx.imageSmoothingEnabled = true;
        oCtx.imageSmoothingQuality = "high";
        oCtx.drawImage(srcImg, 0, 0, originalCanvas.width, originalCanvas.height);

        const slideCandidates =
          initialSlideshowEntries && initialSlideshowEntries.length > 0
            ? initialSlideshowEntries
            : setlogEntries.slice(0, 4);

        const loadedSlides: Array<HTMLImageElement | HTMLCanvasElement> = [editedCanvas];
        for (const entry of slideCandidates) {
          if (entry.imageDataUrl === primaryUrl) continue;
          try {
            const img = await loadImageElement(entry.imageDataUrl);
            if (!active) return;
            loadedSlides.push(img);
          } catch {
            // Skip any broken slide gracefully
          }
        }

        setSources({
          editedCanvas,
          originalCanvas,
          slideshowFrames: loadedSlides,
        });
      } catch {
        if (active) onNotify("Không thể chuẩn bị nguồn ảnh cho xưởng video.");
      } finally {
        if (active) setLoadingSource(false);
      }
    }

    prepare();
    return () => {
      active = false;
    };
  }, [sourceImageUrl, beautyConfig, initialSlideshowEntries, setlogEntries, onNotify]);

  // Real-time 60fps Canvas Preview Loop (Photo Reel mode)
  useEffect(() => {
    if (studioMode !== "photo_reel" || !sources || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;

    const previewScale = 540 / Math.max(dimsInfo.width, dimsInfo.height);
    canvas.width = Math.max(240, Math.round(dimsInfo.width * previewScale));
    canvas.height = Math.max(240, Math.round(dimsInfo.height * previewScale));
    const ctx = canvas.getContext("2d")!;

    let rafId = 0;
    const startTs = performance.now();
    const loopMs = videoConfig.durationSec * 1000;

    const drawLoop = (now: number) => {
      const elapsed = Math.max(0, now - startTs);
      const t = isPlaying ? (elapsed % loopMs) / loopMs : 0.35;
      renderVideoReelFrame(ctx, canvas.width, canvas.height, t, sources, videoConfig);
      if (isPlaying) {
        rafId = requestAnimationFrame(drawLoop);
      }
    };

    rafId = requestAnimationFrame(drawLoop);
    return () => cancelAnimationFrame(rafId);
  }, [studioMode, sources, videoConfig, dimsInfo, isPlaying]);

  // Helper to paint a single processed 60fps video beauty + bokeh frame onto any canvas
  const drawBeautyVideoFrame = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    videoEl: HTMLVideoElement
  ) => {
    const vw = videoEl.videoWidth || 720;
    const vh = videoEl.videoHeight || 1280;
    const sc = Math.max(w / vw, h / vh);
    const dw = vw * sc;
    const dh = vh * sc;
    const dx = (w - dw) / 2;
    const dy = (h - dh) / 2;

    const baseFilter = buildVideoBeautyFilter(videoFilterId, videoSkinSmooth, videoBrightness);
    ctx.clearRect(0, 0, w, h);

    // 1. Background Bokeh blur pass if enabled
    if (videoBokeh > 4) {
      const blurPx = Math.max(2, Math.round((videoBokeh / 100) * Math.min(w, h) * 0.028));
      ctx.save();
      ctx.filter = `${baseFilter} blur(${blurPx}px)`;
      ctx.drawImage(videoEl, dx, dy, dw, dh);
      ctx.restore();

      // 2. Feathered sharp center portrait window over bokeh background
      const sharpCanvas = document.createElement("canvas");
      sharpCanvas.width = w;
      sharpCanvas.height = h;
      const sCtx = sharpCanvas.getContext("2d")!;
      sCtx.filter = baseFilter;
      sCtx.drawImage(videoEl, dx, dy, dw, dh);
      sCtx.filter = "none";

      // Soft portrait elliptical mask
      sCtx.globalCompositeOperation = "destination-in";
      const maskGrad = sCtx.createRadialGradient(
        w * 0.5,
        h * 0.44,
        Math.min(w, h) * 0.16,
        w * 0.5,
        h * 0.48,
        Math.min(w, h) * 0.52
      );
      maskGrad.addColorStop(0, "rgba(0,0,0,1)");
      maskGrad.addColorStop(0.62, "rgba(0,0,0,0.92)");
      maskGrad.addColorStop(1, "rgba(0,0,0,0)");
      sCtx.fillStyle = maskGrad;
      sCtx.fillRect(0, 0, w, h);
      ctx.drawImage(sharpCanvas, 0, 0);
    } else {
      ctx.save();
      ctx.filter = baseFilter;
      ctx.drawImage(videoEl, dx, dy, dw, dh);
      ctx.restore();
    }

    // 3. Soft dreamy skin-glow bloom pass
    if (videoSkinSmooth > 10) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = (videoSkinSmooth / 100) * 0.22;
      ctx.filter = `blur(${Math.max(3, Math.round(Math.min(w, h) * 0.015))}px) brightness(1.08)`;
      ctx.drawImage(videoEl, dx, dy, dw, dh);
      ctx.restore();
    }

    // 4. Optional Caption & Date Stamp
    if (videoConfig.captionText.trim()) {
      ctx.save();
      ctx.font = `700 ${Math.round(w * 0.044)}px "Outfit", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0,0,0,0.65)";
      ctx.shadowBlur = 12;
      ctx.fillText(videoConfig.captionText.trim(), w / 2, h - Math.round(h * 0.075), w * 0.86);
      ctx.restore();
    }
    if (videoConfig.showDateStamp) {
      const now = new Date();
      const stamp = `'${String(now.getFullYear()).slice(-2)} ${String(now.getMonth() + 1).padStart(
        2,
        "0"
      )} ${String(now.getDate()).padStart(2, "0")}`;
      ctx.save();
      ctx.font = `700 ${Math.round(w * 0.032)}px "JetBrains Mono", monospace`;
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(253, 186, 116, 0.9)";
      ctx.fillText(stamp, w - Math.round(w * 0.045), h - Math.round(h * 0.035));
      ctx.restore();
    }
  };

  // Real-time 60fps Video Beauty Preview Loop
  useEffect(() => {
    if (studioMode !== "video_beauty" || !uploadedVideoUrl || !uploadedVideoReady) return;
    const canvas = beautyVideoCanvasRef.current;
    const videoEl = sourceVideoElRef.current;
    if (!canvas || !videoEl) return;

    const previewScale = 540 / Math.max(dimsInfo.width, dimsInfo.height);
    canvas.width = Math.max(240, Math.round(dimsInfo.width * previewScale));
    canvas.height = Math.max(240, Math.round(dimsInfo.height * previewScale));
    const ctx = canvas.getContext("2d")!;

    if (isPlaying) {
      videoEl.play().catch(() => {});
    } else {
      videoEl.pause();
    }

    let rafId = 0;
    const loop = () => {
      if (videoEl.readyState >= 2) {
        drawBeautyVideoFrame(ctx, canvas.width, canvas.height, videoEl);
      }
      if (isPlaying) {
        rafId = requestAnimationFrame(loop);
      }
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  });

  const handleUploadVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUploadedVideoReady(false);
    setUploadedVideoUrl(url);
    setStudioMode("video_beauty");
    onNotify("Đã tải video lên! Kéo thanh Mịn da & Xóa phông Bokeh trực tiếp.");
    e.target.value = "";
  };

  const handleExportBeautyVideo = async () => {
    const videoEl = sourceVideoElRef.current;
    if (!videoEl || !uploadedVideoReady || exporting) return;
    if (typeof MediaRecorder === "undefined") {
      onNotify("Trình duyệt không hỗ trợ xuất video trực tiếp.");
      return;
    }

    setExporting(true);
    setExportPct(1);
    if (exportedResult?.url) {
      URL.revokeObjectURL(exportedResult.url);
      setExportedResult(null);
    }

    try {
      const outW = Math.min(1080, dimsInfo.width);
      const outH = Math.round((outW / dimsInfo.width) * dimsInfo.height);
      const outCanvas = document.createElement("canvas");
      outCanvas.width = outW;
      outCanvas.height = outH;
      const outCtx = outCanvas.getContext("2d")!;

      const durationSec = Math.max(
        3,
        Math.min(15, Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 6)
      );

      videoEl.currentTime = 0;
      await videoEl.play().catch(() => {});

      const stream = outCanvas.captureStream(videoConfig.fps);
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(
        stream,
        codecInfo.mimeType
          ? {
              mimeType: codecInfo.mimeType,
              videoBitsPerSecond: videoConfig.bitrateMbps * 1_000_000,
            }
          : undefined
      );

      const donePromise = new Promise<ExportVideoResult>((resolve, reject) => {
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onerror = () => reject(new Error("Lỗi khi mã hóa video làm đẹp."));
        recorder.onstop = () => {
          const resolvedMime = codecInfo.mimeType || "video/webm";
          const blob = new Blob(chunks, { type: resolvedMime });
          const url = URL.createObjectURL(blob);
          resolve({
            blob,
            url,
            mimeType: resolvedMime,
            filename: `lumasnap-beauty-video-${Date.now()}.${codecInfo.ext}`,
            width: outW,
            height: outH,
            sizeBytes: blob.size,
            codecLabel: codecInfo.label,
          });
        };
      });

      recorder.start(250);
      const startMs = performance.now();
      const targetMs = durationSec * 1000;

      const step = (now: number) => {
        const elapsed = now - startMs;
        drawBeautyVideoFrame(outCtx, outW, outH, videoEl);
        setExportPct(Math.min(99, Math.round((elapsed / targetMs) * 100)));
        if (elapsed < targetMs) {
          requestAnimationFrame(step);
        } else {
          if (recorder.state !== "inactive") recorder.stop();
        }
      };
      requestAnimationFrame(step);

      const result = await donePromise;
      setExportPct(100);
      setExportedResult(result);
      onNotify(`Xuất Video Làm Đẹp ${result.width}×${result.height} · ${videoConfig.fps}fps hoàn tất!`);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Xuất video làm đẹp thất bại.");
    } finally {
      setExporting(false);
    }
  };

  const handleExportVideo = async () => {
    if (studioMode === "video_beauty") {
      await handleExportBeautyVideo();
      return;
    }
    if (!sources || exporting) return;
    setExporting(true);
    setExportPct(1);
    if (exportedResult?.url) {
      URL.revokeObjectURL(exportedResult.url);
      setExportedResult(null);
    }

    try {
      const result = await exportSocialVideoReel(sources, videoConfig, (pct) => {
        setExportPct(pct);
      });
      setExportedResult(result);
      onNotify(`Xuất video siêu nét ${result.width}×${result.height} hoàn tất!`);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Xuất video thất bại.");
    } finally {
      setExporting(false);
    }
  };

  const handleShareExported = async () => {
    if (!exportedResult) return;
    const res = await shareOrDownloadBlob(
      exportedResult.blob,
      exportedResult.filename,
      "Video HD từ LumaSnap Studio"
    );
    onNotify(res === "shared" ? "Đã mở bảng chia sẻ mạng xã hội." : "Đã tải video xuống máy.");
  };

  return (
    <div className="flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_400px] gap-6 items-start">
      <input
        ref={videoFileInputRef}
        type="file"
        accept="video/*"
        onChange={handleUploadVideoFile}
        className="hidden"
      />
      {uploadedVideoUrl && (
        <video
          ref={sourceVideoElRef}
          src={uploadedVideoUrl}
          playsInline
          muted
          loop
          crossOrigin="anonymous"
          onLoadedData={() => setUploadedVideoReady(true)}
          className="hidden"
        />
      )}

      {/* LEFT: Live Animated Video Stage & Export Preview */}
      <section className="w-full space-y-4">
        {/* Top Studio Mode Switcher: Photo Reel vs Live Video Beauty 60fps */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#111115] border border-zinc-800/80">
          <button
            type="button"
            onClick={() => setStudioMode("photo_reel")}
            className={`h-9 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              studioMode === "photo_reel"
                ? "bg-rose-500 text-white"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Tạo Reel từ Ảnh</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioMode("video_beauty")}
            className={`h-9 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              studioMode === "video_beauty"
                ? "bg-rose-500 text-white"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Làm Đẹp Video 60fps</span>
          </button>
        </div>

        <div className="rounded-2xl bg-[#111115] border border-zinc-800/80 overflow-hidden">
          {/* Top Video Spec Strip */}
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-zinc-800/70">
            <div className="flex items-center gap-2 text-xs text-zinc-400 truncate">
              <span className="font-mono-nums text-zinc-100 font-medium">{dimsInfo.label}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-nums">{videoConfig.fps} fps</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-nums">{videoConfig.bitrateMbps} Mbps</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">{codecInfo.label}</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {studioMode === "video_beauty" && (
                <button
                  type="button"
                  onClick={() => videoFileInputRef.current?.click()}
                  className="min-h-[36px] px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-rose-400" />
                  <span>Đổi Video</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="min-h-[36px] px-3 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 whitespace-nowrap"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? "Tạm dừng" : "Chạy thử"}</span>
              </button>
            </div>
          </div>

          {/* Live Stage Viewport */}
          <div className="min-h-[380px] sm:min-h-[480px] max-h-[64vh] bg-[#09090b] flex items-center justify-center p-4 sm:p-6">
            {studioMode === "video_beauty" ? (
              !uploadedVideoUrl ? (
                <div className="text-center space-y-3 max-w-sm">
                  <div className="w-16 h-16 mx-auto rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                    <Video className="w-7 h-7 text-rose-400" />
                  </div>
                  <h3 className="text-base font-semibold text-zinc-100">
                    Làm Đẹp &amp; Xóa Phông Video 60fps
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Tải lên video từ điện thoại/máy tính (hoặc quay trực tiếp ở tab Camera) để áp mịn da sáng mặt, màu phim và xóa phông Bokeh mượt mà!
                  </p>
                  <button
                    type="button"
                    onClick={() => videoFileInputRef.current?.click()}
                    className="min-h-[44px] px-5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Chọn Video Từ Máy</span>
                  </button>
                </div>
              ) : !uploadedVideoReady ? (
                <div className="flex flex-col items-center gap-2.5 text-zinc-400">
                  <Loader2 className="w-7 h-7 animate-spin text-rose-500" />
                  <span className="text-xs">Đang giải mã khung hình video...</span>
                </div>
              ) : (
                <canvas
                  ref={beautyVideoCanvasRef}
                  className="max-w-full max-h-[56vh] w-auto h-auto rounded-2xl shadow-2xl shadow-black/70 border border-zinc-800/70"
                />
              )
            ) : loadingSource ? (
              <div className="flex flex-col items-center gap-2.5 text-zinc-400">
                <Loader2 className="w-7 h-7 animate-spin text-rose-500" />
                <span className="text-xs">Đang dựng khung hình HD...</span>
              </div>
            ) : (
              <canvas
                ref={previewCanvasRef}
                className="max-w-full max-h-[56vh] w-auto h-auto rounded-2xl shadow-2xl shadow-black/70 border border-zinc-800/70"
              />
            )}
          </div>

          {/* Export Progress & Action Footer */}
          <div className="p-4 border-t border-zinc-800/70 bg-[#111115] space-y-3">
            {exporting && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-200 font-medium">
                    Đang kết xuất video siêu nét ({dimsInfo.width}×{dimsInfo.height} · {videoConfig.fps}fps)...
                  </span>
                  <span className="font-mono-nums text-rose-400 font-semibold">{exportPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-all duration-150"
                    style={{ width: `${exportPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-zinc-400">
                {studioMode === "video_beauty"
                  ? "Mịn da thời gian thực · Xóa phông Bokeh · Xuất mượt 60fps"
                  : "Sẵn sàng xuất video siêu nét 60fps để chia sẻ trực tiếp lên mạng xã hội"}
              </div>
              <button
                type="button"
                onClick={handleExportVideo}
                disabled={
                  exporting ||
                  (studioMode === "photo_reel"
                    ? loadingSource || !sources
                    : !uploadedVideoUrl || !uploadedVideoReady)
                }
                className="min-h-[46px] px-5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {exporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Film className="w-4 h-4" />
                )}
                <span>
                  {exporting
                    ? `Đang xuất ${exportPct}%`
                    : studioMode === "video_beauty"
                    ? `Xuất Video Làm Đẹp ${videoConfig.fps}fps`
                    : `Xuất Video ${videoConfig.resolution === "2k" ? "2K" : "1080p"} ${videoConfig.fps}fps`}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Rendered Video Playback & Direct Download Card */}
        {exportedResult && (
          <div className="rounded-2xl bg-[#131318] border border-zinc-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-sm font-semibold text-zinc-100">Video đã sẵn sàng chia sẻ</span>
              </div>
              <div className="text-xs font-mono-nums text-zinc-400">
                {exportedResult.width}×{exportedResult.height} · {exportedResult.codecLabel} ·{" "}
                {(exportedResult.sizeBytes / (1024 * 1024)).toFixed(2)} MB
              </div>
            </div>

            <video
              src={exportedResult.url}
              controls
              playsInline
              loop
              className="w-full max-h-[320px] rounded-xl bg-black border border-zinc-800"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => triggerFileDownload(exportedResult.url, exportedResult.filename)}
                className="min-h-[44px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold flex items-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Tải Xuống Video</span>
              </button>
              <button
                type="button"
                onClick={handleShareExported}
                className="min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium flex items-center gap-2 transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>Chia Sẻ Mạng Xã Hội</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* RIGHT: Video Beauty Tuning OR Motion Controls */}
      <aside className="w-full rounded-2xl bg-[#111115] border border-zinc-800/80 p-4 sm:p-5 space-y-5">
        {studioMode === "video_beauty" ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-zinc-200">Làm Đẹp &amp; Xóa Phông Video</h2>
              <button
                type="button"
                onClick={() => videoFileInputRef.current?.click()}
                className="text-[11px] font-semibold text-rose-400 hover:text-rose-300"
              >
                + Tải Video
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300 font-medium">Mịn da &amp; Sáng mặt</span>
                  <span className="font-mono-nums text-zinc-400">{videoSkinSmooth}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={videoSkinSmooth}
                  onChange={(e) => setVideoSkinSmooth(Number(e.target.value))}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300 font-medium">Xóa phông Bokeh quang học</span>
                  <span className="font-mono-nums text-zinc-400">{videoBokeh}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={videoBokeh}
                  onChange={(e) => setVideoBokeh(Number(e.target.value))}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300 font-medium">Độ sáng khung hình</span>
                  <span className="font-mono-nums text-zinc-400">
                    {videoBrightness >= 0 ? `+${videoBrightness}` : videoBrightness}
                  </span>
                </div>
                <input
                  type="range"
                  min={-25}
                  max={25}
                  value={videoBrightness}
                  onChange={(e) => setVideoBrightness(Number(e.target.value))}
                  className="studio-slider"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-zinc-800/70">
              <div className="text-xs font-semibold text-zinc-300">Bộ màu phim trực tiếp</div>
              <div className="grid grid-cols-2 gap-1.5">
                {FILTER_PRESETS.slice(0, 8).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setVideoFilterId(preset.id)}
                    className={`h-9 px-2.5 rounded-xl text-xs font-medium flex items-center gap-2 border transition-colors ${
                      videoFilterId === preset.id
                        ? "bg-zinc-100 text-zinc-950 border-white"
                        : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${preset.swatch[0]}, ${preset.swatch[1]})`,
                      }}
                    />
                    <span className="truncate">{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Motion Style Picker */
          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold text-zinc-200">Hiệu Ứng Chuyển Động Reel</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {MOTION_STYLES.map((st) => {
                const active = videoConfig.motionStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setVideoConfig((prev) => ({ ...prev, motionStyle: st.id }))}
                    className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                      active
                        ? "bg-rose-500/15 border-rose-500 text-white"
                        : "bg-zinc-900/90 border-zinc-800/80 text-zinc-300 hover:border-zinc-700"
                    }`}
                  >
                    <div className="text-xs font-semibold">{st.name}</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">{st.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Aspect Ratio */}
        <div className="space-y-2 pt-3 border-t border-zinc-800/70">
          <h3 className="text-xs font-semibold text-zinc-300">Khung Hình Mạng Xã Hội</h3>
          <div className="grid grid-cols-2 gap-2">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setVideoConfig((prev) => ({ ...prev, aspectRatio: opt.id }))}
                className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-colors ${
                  videoConfig.aspectRatio === opt.id
                    ? "bg-zinc-100 text-zinc-950 border-white"
                    : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700"
                }`}
              >
                <div className="text-xs font-bold font-mono-nums">{opt.label}</div>
                <div
                  className={`text-[11px] ${
                    videoConfig.aspectRatio === opt.id ? "text-zinc-600" : "text-zinc-500"
                  }`}
                >
                  {opt.platform}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Resolution, FPS, Duration */}
        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-zinc-800/70">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-zinc-300">Độ phân giải</div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
              {(["1080p", "2k"] as VideoResolution[]).map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => setVideoConfig((prev) => ({ ...prev, resolution: res }))}
                  className={`h-8 rounded-lg text-xs font-mono-nums font-medium transition-colors ${
                    videoConfig.resolution === res
                      ? "bg-rose-500 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {res === "2k" ? "2K HD" : "1080p"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-zinc-300">Tốc độ khung hình</div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
              {([30, 60] as const).map((fps) => (
                <button
                  key={fps}
                  type="button"
                  onClick={() => setVideoConfig((prev) => ({ ...prev, fps }))}
                  className={`h-8 rounded-lg text-xs font-mono-nums font-medium transition-colors ${
                    videoConfig.fps === fps
                      ? "bg-rose-500 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {fps}fps
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Duration & Bitrate */}
        <div className="space-y-3 pt-3 border-t border-zinc-800/70">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-zinc-300">Thời lượng Video</div>
            <div className="grid grid-cols-4 gap-1.5">
              {([4, 6, 8, 10] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setVideoConfig((prev) => ({ ...prev, durationSec: sec }))}
                  className={`h-9 rounded-lg text-xs font-mono-nums font-medium border transition-colors ${
                    videoConfig.durationSec === sec
                      ? "bg-zinc-100 text-zinc-950 border-white"
                      : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300 font-medium">Bitrate Siêu Nét</span>
              <span className="font-mono-nums text-zinc-400">{videoConfig.bitrateMbps} Mbps</span>
            </div>
            <input
              type="range"
              min={8}
              max={24}
              step={2}
              value={videoConfig.bitrateMbps}
              onChange={(e) =>
                setVideoConfig((prev) => ({ ...prev, bitrateMbps: Number(e.target.value) }))
              }
              className="studio-slider"
            />
          </div>
        </div>

        {/* Soundtrack & Caption */}
        <div className="space-y-3 pt-3 border-t border-zinc-800/70">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-zinc-400" />
              <span>Nhạc nền tự tạo kèm Video</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {AUDIO_OPTIONS.map((au) => (
                <button
                  key={au.id}
                  type="button"
                  onClick={() => setVideoConfig((prev) => ({ ...prev, audioTrack: au.id }))}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium border transition-colors ${
                    videoConfig.audioTrack === au.id
                      ? "bg-rose-500/15 border-rose-500 text-rose-200"
                      : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700"
                  }`}
                >
                  {au.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="video-caption-input" className="block text-xs font-medium text-zinc-300">
              Dòng chữ trên Video
            </label>
            <input
              id="video-caption-input"
              type="text"
              maxLength={60}
              value={videoConfig.captionText}
              onChange={(e) =>
                setVideoConfig((prev) => ({ ...prev, captionText: e.target.value }))
              }
              placeholder="Ví dụ: Một ngày thật dịu nắng..."
              className="w-full h-10 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />
          </div>

          <label className="flex items-center justify-between pt-1 cursor-pointer">
            <span className="text-xs font-medium text-zinc-300">Hiển thị dấu ngày phim CCD</span>
            <input
              type="checkbox"
              checked={videoConfig.showDateStamp}
              onChange={(e) =>
                setVideoConfig((prev) => ({ ...prev, showDateStamp: e.target.checked }))
              }
              className="w-4 h-4 accent-rose-500 rounded cursor-pointer"
            />
          </label>
        </div>
      </aside>
    </div>
  );
}
