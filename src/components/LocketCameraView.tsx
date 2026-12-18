import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  FlipHorizontal2,
  ImagePlus,
  Loader2,
  MapPin,
  Send,
  Sliders,
  Sparkles,
  Timer,
  Users,
  X,
} from "lucide-react";
import { canvasToCompactJpeg, loadImageElement, renderBeautyCanvas } from "../lib/beautyEngine";
import { DEFAULT_BEAUTY_CONFIG, FILTER_PRESETS, SAMPLE_ASSETS, getFilterById } from "../lib/filters";
import type { AudienceScope, BeautyConfig, SuperResScale } from "../types/studio";

interface LocketCameraViewProps {
  onSendToSetlog: (payload: {
    imageDataUrl: string;
    thumbDataUrl: string;
    caption: string;
    mood: string;
    locationLabel: string;
    audience: AudienceScope;
    filterName: string;
    width: number;
    height: number;
    upscaled: SuperResScale;
  }) => Promise<void>;
  onOpenInEditor: (imageUrl: string, patch?: Partial<BeautyConfig>) => void;
  onNotify: (msg: string) => void;
}

const CAMERA_FILTERS = FILTER_PRESETS.slice(0, 10);
const MOOD_PRESETS = ["Nắng sớm", "Cà phê", "Thư giãn", "Đêm phố", "Vui vẻ", "Đi chơi"];

function getLiveCssFilter(filterId: string, beautyLevel: number): string {
  const smoothLift = 1 + (beautyLevel / 100) * 0.08;
  switch (filterId) {
    case "seoul_dew":
      return `brightness(${(1.06 * smoothLift).toFixed(2)}) contrast(0.96) saturate(1.08)`;
    case "peach_milk":
      return `brightness(${(1.07 * smoothLift).toFixed(2)}) sepia(0.14) saturate(1.16) hue-rotate(-6deg)`;
    case "tokyo_soft":
      return `brightness(${(1.05 * smoothLift).toFixed(2)}) contrast(0.94) saturate(0.92) hue-rotate(8deg)`;
    case "porcelain":
      return `brightness(${(1.12 * smoothLift).toFixed(2)}) contrast(0.95) saturate(0.94)`;
    case "rose_quartz":
      return `brightness(${(1.04 * smoothLift).toFixed(2)}) saturate(1.18) hue-rotate(-10deg)`;
    case "honey_glow":
      return `brightness(${(1.05 * smoothLift).toFixed(2)}) sepia(0.22) saturate(1.22)`;
    case "creamy_latte":
      return `brightness(${(1.04 * smoothLift).toFixed(2)}) sepia(0.18) contrast(0.95) saturate(0.9)`;
    case "sakura_mist":
      return `brightness(${(1.08 * smoothLift).toFixed(2)}) contrast(0.93) saturate(1.1) hue-rotate(-8deg)`;
    case "velvet_matte":
      return `brightness(${(1.0 * smoothLift).toFixed(2)}) contrast(1.08) saturate(0.84)`;
    default:
      return `brightness(${smoothLift.toFixed(2)})`;
  }
}

export default function LocketCameraView({
  onSendToSetlog,
  onOpenInEditor,
  onNotify,
}: LocketCameraViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [ratio, setRatio] = useState<"1:1" | "3:4">("1:1");
  const [timerSec, setTimerSec] = useState<0 | 3 | 5>(0);
  const [countdown, setCountdown] = useState<number>(0);

  const [liveFilterId, setLiveFilterId] = useState<string>("seoul_dew");
  const [beautyLevel, setBeautyLevel] = useState<number>(52);
  const [flashEffect, setFlashEffect] = useState<boolean>(false);

  // Captured Locket composer state
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedDims, setCapturedDims] = useState<{ w: number; h: number }>({ w: 1080, h: 1080 });
  const [caption, setCaption] = useState<string>("");
  const [mood, setMood] = useState<string>("Nắng sớm");
  const [locationLabel, setLocationLabel] = useState<string>("Sài Gòn");
  const [audience, setAudience] = useState<AudienceScope>("close");
  const [aiCaptionLoading, setAiCaptionLoading] = useState<boolean>(false);
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [sending, setSending] = useState<boolean>(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Trình duyệt không hỗ trợ camera trực tiếp. Bạn có thể chụp nhanh từ ảnh máy hoặc ảnh mẫu.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode,
          width: { ideal: 1280 },
          height: { ideal: 1280 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraReady(true);
    } catch {
      setCameraError(
        "Chưa cấp quyền camera hoặc thiết bị không có webcam. Chọn ảnh từ thiết bị hoặc thử chụp nhanh mẫu bên dưới."
      );
    }
  }, [facingMode, stopCamera]);

  useEffect(() => {
    if (!capturedUrl) {
      startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [capturedUrl, startCamera, stopCamera]);

  const processCapturedSource = async (src: HTMLImageElement | HTMLCanvasElement) => {
    const captureConfig: BeautyConfig = {
      ...DEFAULT_BEAUTY_CONFIG,
      skinSmooth: beautyLevel,
      skinBright: Math.round(beautyLevel * 0.4),
      rosyGlow: Math.round(beautyLevel * 0.28),
      blemishSoft: Math.round(beautyLevel * 0.55),
      eyeSharp: 40,
      filterId: liveFilterId,
      filterStrength: liveFilterId === "original" ? 0 : 72,
      bloom: Math.round(beautyLevel * 0.25),
    };
    const processed = renderBeautyCanvas(src, captureConfig, { mode: "export" });
    setCapturedDims({ w: processed.width, h: processed.height });
    setCapturedUrl(canvasToCompactJpeg(processed, 1440, 0.93));
    setAiSuggestions([]);
  };

  const executeShutter = async () => {
    setFlashEffect(true);
    setTimeout(() => setFlashEffect(false), 180);

    if (cameraReady && videoRef.current && videoRef.current.videoWidth > 0) {
      const video = videoRef.current;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const targetAspect = ratio === "1:1" ? 1 : 3 / 4;

      let cropW = vw;
      let cropH = vh;
      if (vw / vh > targetAspect) {
        cropW = Math.round(vh * targetAspect);
      } else {
        cropH = Math.round(vw / targetAspect);
      }
      const sx = Math.round((vw - cropW) / 2);
      const sy = Math.round((vh - cropH) / 2);

      const snapCanvas = document.createElement("canvas");
      snapCanvas.width = Math.min(1200, cropW);
      snapCanvas.height = Math.round(snapCanvas.width / targetAspect);
      const ctx = snapCanvas.getContext("2d")!;

      if (facingMode === "user") {
        ctx.translate(snapCanvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, snapCanvas.width, snapCanvas.height);
      stopCamera();
      await processCapturedSource(snapCanvas);
    } else {
      // Seamless demo capture from high-res sample portrait so users without webcam can still test full Locket flow!
      const fallbackSample = SAMPLE_ASSETS[Math.floor(Math.random() * SAMPLE_ASSETS.length)];
      try {
        const img = await loadImageElement(fallbackSample.url);
        await processCapturedSource(img);
        setLocationLabel(fallbackSample.location);
        setMood(fallbackSample.mood);
      } catch {
        onNotify("Không thể chụp ảnh mẫu lúc này.");
      }
    }
  };

  const handleTriggerCapture = () => {
    if (countdown > 0) return;
    if (timerSec === 0) {
      executeShutter();
      return;
    }
    setCountdown(timerSec);
    let remaining = timerSec;
    const interval = setInterval(() => {
      remaining -= 1;
      setCountdown(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        executeShutter();
      }
    }, 1000);
  };

  const handlePickFromDevice = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === "string") {
        stopCamera();
        const img = await loadImageElement(reader.result);
        await processCapturedSource(img);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleGenerateAiCaption = async () => {
    if (!capturedUrl || aiCaptionLoading) return;
    setAiCaptionLoading(true);
    try {
      const img = await loadImageElement(capturedUrl);
      const compact = canvasToCompactJpeg(img, 512, 0.8);
      const res = await fetch("/api/ai/caption", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: compact }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Không thể tạo chú thích.");
      const list = Array.isArray(json.captionsVi) ? json.captionsVi : [];
      setAiSuggestions(list);
      if (list[0]) setCaption(list[0]);
      if (json.moodVi) setMood(json.moodVi);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Lỗi gợi ý chú thích AI.");
    } finally {
      setAiCaptionLoading(false);
    }
  };

  const handlePublishLocket = async () => {
    if (!capturedUrl || sending) return;
    setSending(true);
    try {
      const img = await loadImageElement(capturedUrl);
      const thumb = canvasToCompactJpeg(img, 540, 0.82);
      await onSendToSetlog({
        imageDataUrl: capturedUrl,
        thumbDataUrl: thumb,
        caption: caption.trim() || "Khoảnh khắc nhanh trên LumaSnap",
        mood,
        locationLabel: locationLabel.trim() || "Hôm nay",
        audience,
        filterName: getFilterById(liveFilterId).name,
        width: capturedDims.w,
        height: capturedDims.h,
        upscaled: 1,
      });
      setCapturedUrl(null);
      setCaption("");
      setAiSuggestions([]);
      onNotify("Đã gửi khoảnh khắc vào Nhật ký ảnh.");
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Không thể gửi khoảnh khắc.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] gap-6 items-start">
      {/* LEFT: Locket Live Squircle Viewfinder / Captured Preview */}
      <div className="w-full max-w-[460px] mx-auto space-y-4">
        {/* Iconic Locket Squircle Frame */}
        <div
          className={`relative w-full overflow-hidden rounded-[36px] bg-[#111115] border border-zinc-800 shadow-2xl shadow-black/60 ${
            ratio === "1:1" ? "aspect-square" : "aspect-[3/4]"
          }`}
        >
          {capturedUrl ? (
            <>
              <img
                src={capturedUrl}
                alt="Ảnh vừa chụp"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              {caption.trim() && (
                <div className="absolute bottom-5 left-1/2 -translate-x-1/2 max-w-[85%] px-4 py-2 rounded-full bg-zinc-950/75 backdrop-blur-md text-sm font-medium text-white text-center truncate">
                  {caption}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setCapturedUrl(null);
                  setAiSuggestions([]);
                }}
                className="absolute top-4 right-4 w-11 h-11 rounded-full bg-zinc-950/70 backdrop-blur-md text-white flex items-center justify-center hover:bg-zinc-900 transition-colors"
                aria-label="Chụp lại"
              >
                <X className="w-5 h-5" />
              </button>
            </>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover transition-all duration-150 ${
                  facingMode === "user" ? "-scale-x-100" : ""
                } ${cameraReady ? "opacity-100" : "opacity-0"}`}
                style={{ filter: getLiveCssFilter(liveFilterId, beautyLevel) }}
              />

              {/* Clean fallback stage when device camera is unavailable */}
              {!cameraReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-zinc-900 to-[#09090b]">
                  <div className="w-16 h-16 rounded-2xl bg-zinc-800/80 border border-zinc-700/70 flex items-center justify-center mb-4">
                    <Camera className="w-7 h-7 text-rose-400" />
                  </div>
                  <h3 className="text-base font-semibold text-zinc-100">Camera Làm Đẹp Trực Tiếp</h3>
                  <p className="text-xs text-zinc-400 mt-1.5 max-w-xs leading-relaxed">
                    {cameraError || "Đang kết nối camera làm đẹp thời gian thực..."}
                  </p>
                  <div className="flex items-center gap-2 mt-4">
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      className="min-h-[42px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors"
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>Chọn Ảnh Máy</span>
                    </button>
                    <button
                      type="button"
                      onClick={executeShutter}
                      className="min-h-[42px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-xs font-semibold text-white transition-colors"
                    >
                      Chụp Thử Ngay
                    </button>
                  </div>
                </div>
              )}

              {/* Subtle Top Viewfinder Controls */}
              <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setRatio((r) => (r === "1:1" ? "3:4" : "1:1"))}
                  className="min-h-[38px] px-3 rounded-full bg-zinc-950/65 backdrop-blur-md text-xs font-mono-nums font-medium text-zinc-100 hover:bg-zinc-950/85 transition-colors"
                >
                  {ratio}
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTimerSec((t) => (t === 0 ? 3 : t === 3 ? 5 : 0))}
                    className="min-h-[38px] px-3 rounded-full bg-zinc-950/65 backdrop-blur-md text-xs font-medium text-zinc-100 flex items-center gap-1 hover:bg-zinc-950/85 transition-colors"
                  >
                    <Timer className="w-3.5 h-3.5" />
                    <span className="font-mono-nums">{timerSec === 0 ? "Tắt" : `${timerSec}s`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFacingMode((m) => (m === "user" ? "environment" : "user"))}
                    className="min-h-[38px] min-w-[38px] rounded-full bg-zinc-950/65 backdrop-blur-md text-zinc-100 flex items-center justify-center hover:bg-zinc-950/85 transition-colors"
                    aria-label="Đổi camera trước sau"
                  >
                    <FlipHorizontal2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Countdown Overlay */}
              {countdown > 0 && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-[2px]">
                  <span className="font-display text-7xl font-bold text-white drop-shadow-lg font-mono-nums">
                    {countdown}
                  </span>
                </div>
              )}

              {/* Shutter Flash */}
              {flashEffect && <div className="absolute inset-0 bg-white/85 pointer-events-none" />}
            </>
          )}
        </div>

        {/* Thumb-Zone Shutter Controls (when live) */}
        {!capturedUrl && (
          <div className="space-y-4">
            {/* Horizontal B52 Live Filter Carousel */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
              {CAMERA_FILTERS.map((preset) => {
                const active = liveFilterId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setLiveFilterId(preset.id)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium flex items-center gap-2 whitespace-nowrap shrink-0 border transition-colors ${
                      active
                        ? "bg-zinc-100 text-zinc-950 border-white"
                        : "bg-[#111115] text-zinc-300 border-zinc-800 hover:border-zinc-700"
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${preset.swatch[0]}, ${preset.swatch[1]})`,
                      }}
                    />
                    <span>{preset.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Tactile Shutter Row */}
            <div className="flex items-center justify-between px-4">
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/*"
                onChange={handlePickFromDevice}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="w-12 h-12 rounded-2xl bg-[#141418] border border-zinc-800 hover:border-zinc-600 text-zinc-200 flex items-center justify-center transition-colors"
                aria-label="Chọn ảnh từ thư viện"
              >
                <ImagePlus className="w-5 h-5" />
              </button>

              {/* Main Locket Shutter Ring */}
              <button
                type="button"
                onClick={handleTriggerCapture}
                className="w-20 h-20 rounded-full p-1.5 border-[3.5px] border-rose-500 flex items-center justify-center active:scale-95 transition-transform"
                aria-label="Chụp ảnh ngay"
              >
                <span className="w-full h-full rounded-full bg-white hover:bg-zinc-100 transition-colors" />
              </button>

              <button
                type="button"
                onClick={() => setBeautyLevel((b) => (b === 0 ? 45 : b < 70 ? 75 : 0))}
                className={`w-12 h-12 rounded-2xl border flex flex-col items-center justify-center transition-colors ${
                  beautyLevel > 0
                    ? "bg-rose-500/15 border-rose-500/60 text-rose-300"
                    : "bg-[#141418] border-zinc-800 text-zinc-400"
                }`}
                aria-label="Đổi mức làm mịn da"
              >
                <Sparkles className="w-4 h-4" />
                <span className="text-[10px] font-mono-nums mt-0.5">{beautyLevel}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* RIGHT: Live Beauty Tuning OR Post-Capture Locket & Setlog Composer */}
      <div className="w-full rounded-2xl bg-[#111115] border border-zinc-800/80 p-5 space-y-5">
        {!capturedUrl ? (
          <>
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-100">
                Camera Làm Đẹp Tức Thì
              </h2>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Chụp nhanh khung vuông 1:1 hoặc chân dung 3:4 với làm mịn da thời gian thực, sau đó lưu thẳng vào Nhật ký ảnh hoặc mở sang phòng chỉnh 4K.
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t border-zinc-800/70">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300 font-medium">Mức làm mịn &amp; sáng da trực tiếp</span>
                <span className="font-mono-nums text-zinc-400">{beautyLevel}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={90}
                value={beautyLevel}
                onChange={(e) => setBeautyLevel(Number(e.target.value))}
                className="studio-slider"
              />
            </div>

            <div className="space-y-2.5 pt-2 border-t border-zinc-800/70">
              <div className="text-xs font-semibold text-zinc-300">Hoặc chọn nhanh ảnh mẫu để lưu khoảnh khắc</div>
              <div className="grid grid-cols-3 gap-2">
                {SAMPLE_ASSETS.slice(0, 3).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={async () => {
                      stopCamera();
                      const img = await loadImageElement(item.url);
                      await processCapturedSource(img);
                      setCaption(item.caption);
                      setMood(item.mood);
                      setLocationLabel(item.location);
                    }}
                    className="group relative aspect-square rounded-xl overflow-hidden border border-zinc-800 hover:border-rose-500/70 transition-colors"
                  >
                    <img
                      src={item.url}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-2 text-left">
                      <div className="text-[11px] font-medium text-white truncate">{item.title}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-zinc-100">
                Lưu Khoảnh Khắc Vào Nhật Ký
              </h2>
              <span className="text-xs font-mono-nums text-zinc-400">
                {capturedDims.w} × {capturedDims.h}
              </span>
            </div>

            {/* Caption + AI Caption button */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="locket-caption" className="text-xs font-medium text-zinc-300">
                  Chú thích khoảnh khắc
                </label>
                <button
                  type="button"
                  onClick={handleGenerateAiCaption}
                  disabled={aiCaptionLoading}
                  className="text-xs font-medium text-rose-400 hover:text-rose-300 flex items-center gap-1 disabled:opacity-50"
                >
                  {aiCaptionLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>AI Gợi Ý Caption</span>
                </button>
              </div>
              <input
                id="locket-caption"
                type="text"
                maxLength={70}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Viết vài chữ cho bạn thân..."
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
              />
              {aiSuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {aiSuggestions.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCaption(s)}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Mood Selector */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-zinc-300">Nhãn Nhật Ký Ảnh</div>
              <div className="flex flex-wrap gap-1.5">
                {MOOD_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMood(m)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors ${
                      mood === m
                        ? "bg-rose-500 text-white"
                        : "bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-zinc-700"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Location & Audience */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="locket-loc" className="text-xs font-medium text-zinc-300 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Địa điểm</span>
                </label>
                <input
                  id="locket-loc"
                  type="text"
                  maxLength={32}
                  value={locationLabel}
                  onChange={(e) => setLocationLabel(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
                />
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-zinc-300 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Gửi tới</span>
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
                  {([
                    { id: "close" as AudienceScope, label: "Bạn thân" },
                    { id: "friends" as AudienceScope, label: "Tất cả" },
                    { id: "private" as AudienceScope, label: "Riêng tư" },
                  ]).map((aud) => (
                    <button
                      key={aud.id}
                      type="button"
                      onClick={() => setAudience(aud.id)}
                      className={`h-8 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                        audience === aud.id
                          ? "bg-zinc-100 text-zinc-950"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {aud.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Primary Actions */}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={handlePublishLocket}
                disabled={sending}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Gửi &amp; Lưu Nhật Ký</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onOpenInEditor(capturedUrl, {
                    filterId: liveFilterId,
                    skinSmooth: beautyLevel,
                    captionOverlay: caption,
                  })
                }
                className="min-h-[46px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Sliders className="w-4 h-4" />
                <span>Chỉnh Sâu 4K</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
