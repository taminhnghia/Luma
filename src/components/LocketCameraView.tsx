import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Clock,
  Download,
  Film,
  FlipHorizontal2,
  Focus,
  ImagePlus,
  LayoutPanelTop,
  Loader2,
  Lock,
  MapPin,
  PersonStanding,
  Send,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Timer,
  Unlock,
  Users,
  Video,
  X,
} from "lucide-react";
import { canvasToCompactJpeg, loadImageElement, renderBeautyCanvas } from "../lib/beautyEngine";
import { DEFAULT_BEAUTY_CONFIG, FILTER_PRESETS, SAMPLE_ASSETS, getFilterById } from "../lib/filters";
import { pickBestVideoCodec, triggerFileDownload } from "../lib/videoExporter";
import type { AudienceScope, BeautyConfig, CameraProMode, SuperResScale } from "../types/studio";

type PoseGuideId = "none" | "side_34" | "chin_rest" | "shoulder_turn" | "full_body";

interface LocketCameraViewProps {
  initialMode?: CameraProMode;
  onOpenPhotobooth?: (capturedShots?: string[]) => void;
  onSendVideoToStudio?: (videoUrl: string) => void;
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

const CAMERA_MODES: Array<{
  id: CameraProMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "standard", label: "Chuẩn Sắc", icon: Camera },
  { id: "glow", label: "Phát Sáng", icon: Sun },
  { id: "film", label: "Film", icon: Film },
  { id: "timestamp", label: "Thời Gian", icon: Clock },
  { id: "photobooth", label: "4-Cut", icon: LayoutPanelTop },
];

const GLOW_LIGHT_TONES: Array<{ id: string; label: string; color: string; glow: string }> = [
  { id: "milk", label: "Trắng Sữa", color: "#fff8f0", glow: "rgba(255, 248, 240, 0.72)" },
  { id: "peach", label: "Hồng Đào", color: "#ffccd5", glow: "rgba(255, 204, 213, 0.75)" },
  { id: "sun", label: "Vàng Nắng", color: "#fde68a", glow: "rgba(253, 230, 138, 0.72)" },
  { id: "lavender", label: "Oải Hương", color: "#ddd6fe", glow: "rgba(221, 214, 254, 0.72)" },
  { id: "mint", label: "Xanh Ngọc", color: "#bae6fd", glow: "rgba(186, 230, 253, 0.72)" },
];

const POSE_GUIDES: Array<{ id: PoseGuideId; label: string; tip: string }> = [
  { id: "none", label: "Tắt dáng", tip: "Khung ngắm tự do không lưới dáng." },
  { id: "side_34", label: "Góc nghiêng 3/4", tip: "Xoay mặt nhẹ 25°, cằm hơi hạ giúp thon gọn khuôn mặt." },
  { id: "chin_rest", label: "Chống cằm", tip: "Đặt nhẹ bàn tay dưới cằm, ánh mắt hướng ống kính tự nhiên." },
  { id: "shoulder_turn", label: "Ngoái vai", tip: "Xoay vai 45°, ngoái đầu nhìn qua vai tạo nét thanh thoát." },
  { id: "full_body", label: "Toàn thân 1/3", tip: "Đặt chân sát mép dưới khung hình, khoảng trời chiếm 1/3 trên." },
];

function PoseGuideOverlay({ pose }: { pose: PoseGuideId }) {
  if (pose === "none") return null;
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid meet"
      className="absolute inset-0 w-full h-full pointer-events-none opacity-80"
    >
      {pose === "side_34" && (
        <g fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="0.7" strokeDasharray="2 1.5">
          <ellipse cx="48" cy="38" rx="16" ry="21" transform="rotate(-7 48 38)" />
          <path d="M24 92 C26 70, 34 62, 46 61 C60 60, 72 68, 78 92" />
          <line x1="39" y1="35" x2="56" y2="33" stroke="rgba(251,113,133,0.85)" />
        </g>
      )}
      {pose === "chin_rest" && (
        <g fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="0.7" strokeDasharray="2 1.5">
          <ellipse cx="52" cy="36" rx="15" ry="19" transform="rotate(6 52 36)" />
          <path d="M38 56 C44 58, 52 58, 58 55" stroke="rgba(251,113,133,0.9)" />
          <path d="M36 58 L32 82 M42 59 L40 86 M22 95 C25 74, 34 66, 48 66 C64 66, 74 74, 78 95" />
        </g>
      )}
      {pose === "shoulder_turn" && (
        <g fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="0.7" strokeDasharray="2 1.5">
          <ellipse cx="56" cy="34" rx="14" ry="18" transform="rotate(-10 56 34)" />
          <path d="M18 88 C24 66, 36 58, 52 57 C66 56, 76 62, 82 78" />
          <path d="M32 62 C40 64, 48 72, 50 92" stroke="rgba(251,113,133,0.85)" />
        </g>
      )}
      {pose === "full_body" && (
        <g fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="0.65" strokeDasharray="2 1.5">
          <line x1="0" y1="33.3" x2="100" y2="33.3" stroke="rgba(255,255,255,0.3)" />
          <line x1="0" y1="66.6" x2="100" y2="66.6" stroke="rgba(255,255,255,0.3)" />
          <circle cx="50" cy="24" r="7" />
          <path d="M38 35 C42 32, 58 32, 62 35 L64 62 L57 62 L58 93 M42 62 L41 93 M38 35 L36 62 L42 62" />
          <line x1="25" y1="94" x2="75" y2="94" stroke="rgba(251,191,36,0.9)" />
        </g>
      )}
    </svg>
  );
}

function getLiveCssFilter(filterId: string, beautyLevel: number, exposureBias = 0): string {
  const smoothLift = 1 + (beautyLevel / 100) * 0.08 + exposureBias * 0.012;
  const clampedLift = Math.max(0.62, Math.min(1.48, smoothLift));
  switch (filterId) {
    case "seoul_dew":
      return `brightness(${(1.06 * clampedLift).toFixed(2)}) contrast(0.96) saturate(1.08)`;
    case "peach_milk":
      return `brightness(${(1.07 * clampedLift).toFixed(2)}) sepia(0.14) saturate(1.16) hue-rotate(-6deg)`;
    case "tokyo_soft":
      return `brightness(${(1.05 * clampedLift).toFixed(2)}) contrast(0.94) saturate(0.92) hue-rotate(8deg)`;
    case "porcelain":
      return `brightness(${(1.12 * clampedLift).toFixed(2)}) contrast(0.95) saturate(0.94)`;
    case "rose_quartz":
      return `brightness(${(1.04 * clampedLift).toFixed(2)}) saturate(1.18) hue-rotate(-10deg)`;
    case "honey_glow":
      return `brightness(${(1.05 * clampedLift).toFixed(2)}) sepia(0.22) saturate(1.22)`;
    case "creamy_latte":
      return `brightness(${(1.04 * clampedLift).toFixed(2)}) sepia(0.18) contrast(0.95) saturate(0.9)`;
    case "sakura_mist":
      return `brightness(${(1.08 * clampedLift).toFixed(2)}) contrast(0.93) saturate(1.1) hue-rotate(-8deg)`;
    case "velvet_matte":
      return `brightness(${(1.0 * clampedLift).toFixed(2)}) contrast(1.08) saturate(0.84)`;
    default:
      return `brightness(${clampedLift.toFixed(2)})`;
  }
}

export default function LocketCameraView({
  initialMode = "standard",
  onOpenPhotobooth,
  onSendVideoToStudio,
  onSendToSetlog,
  onOpenInEditor,
  onNotify,
}: LocketCameraViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraMode, setCameraMode] = useState<CameraProMode>(initialMode);
  const [glowToneId, setGlowToneId] = useState<string>("milk");
  const [glowIntensity, setGlowIntensity] = useState<number>(85);
  const [nowClock, setNowClock] = useState<string>("");

  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [ratio, setRatio] = useState<"1:1" | "3:4">("1:1");
  const [timerSec, setTimerSec] = useState<0 | 3 | 5>(0);
  const [countdown, setCountdown] = useState<number>(0);

  const [liveFilterId, setLiveFilterId] = useState<string>("seoul_dew");
  const [beautyLevel, setBeautyLevel] = useState<number>(52);
  const [flashEffect, setFlashEffect] = useState<boolean>(false);

  // Pose Guide, Tap-to-Focus & Exposure Lock, and Live Beauty Video Recording
  const [poseGuide, setPoseGuide] = useState<PoseGuideId>("none");
  const [exposureBias, setExposureBias] = useState<number>(0);
  const [focusReticle, setFocusReticle] = useState<{ x: number; y: number; locked: boolean } | null>(null);
  const [captureKind, setCaptureKind] = useState<"photo" | "video">("photo");
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);
  const [recordedVideoUrl, setRecordedVideoUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordRafRef = useRef<number>(0);
  const recordTimerRef = useRef<number | null>(null);

  // Auto-Timer 4-Cut Photobooth Burst State
  const [burstRunning, setBurstRunning] = useState<boolean>(false);
  const [burstShots, setBurstShots] = useState<string[]>([]);
  const burstAbortRef = useRef<boolean>(false);

  // Captured composer state
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedDims, setCapturedDims] = useState<{ w: number; h: number }>({ w: 1080, h: 1080 });
  const [caption, setCaption] = useState<string>("");
  const [mood, setMood] = useState<string>("Nắng sớm");
  const [locationLabel, setLocationLabel] = useState<string>("Sài Gòn");
  const [audience, setAudience] = useState<AudienceScope>("close");
  const [aiCaptionLoading, setAiCaptionLoading] = useState<boolean>(false);
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [sending, setSending] = useState<boolean>(false);

  const activeGlowTone =
    GLOW_LIGHT_TONES.find((t) => t.id === glowToneId) ?? GLOW_LIGHT_TONES[0];
  const activePoseMeta = POSE_GUIDES.find((p) => p.id === poseGuide) ?? POSE_GUIDES[0];

  useEffect(() => {
    setCameraMode(initialMode);
    if (initialMode === "film") {
      setLiveFilterId("honey_glow");
    } else if (initialMode === "standard") {
      setLiveFilterId("seoul_dew");
    }
  }, [initialMode]);

  useEffect(() => {
    const updateClock = () => {
      const d = new Date();
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const yy = d.getFullYear();
      const hh = String(d.getHours()).padStart(2, "0");
      const mi = String(d.getMinutes()).padStart(2, "0");
      setNowClock(`${dd}.${mm}.${yy} · ${hh}:${mi}`);
    };
    updateClock();
    const id = window.setInterval(updateClock, 15000);
    return () => window.clearInterval(id);
  }, []);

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
    if (!capturedUrl && !recordedVideoUrl) {
      startCamera();
    }
    return () => {
      stopCamera();
      if (recordRafRef.current) cancelAnimationFrame(recordRafRef.current);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    };
  }, [capturedUrl, recordedVideoUrl, startCamera, stopCamera]);

  const stopLiveBeautyRecording = useCallback(() => {
    if (recordRafRef.current) {
      cancelAnimationFrame(recordRafRef.current);
      recordRafRef.current = 0;
    }
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const startLiveBeautyRecording = async () => {
    if (isRecording) {
      stopLiveBeautyRecording();
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      onNotify("Trình duyệt chưa hỗ trợ quay video trực tiếp.");
      return;
    }

    const targetAspect = ratio === "1:1" ? 1 : 3 / 4;
    const recCanvas = document.createElement("canvas");
    recCanvas.width = 720;
    recCanvas.height = Math.round(720 / targetAspect);
    const rCtx = recCanvas.getContext("2d")!;

    let fallbackImg: HTMLImageElement | null = null;
    if (!cameraReady || !videoRef.current || videoRef.current.videoWidth === 0) {
      fallbackImg = await loadImageElement(SAMPLE_ASSETS[0].url).catch(() => null);
    }

    const codec = pickBestVideoCodec();
    const stream = recCanvas.captureStream(30);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(
      stream,
      codec.mimeType ? { mimeType: codec.mimeType, videoBitsPerSecond: 6_000_000 } : undefined
    );
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: codec.mimeType || "video/webm" });
      if (blob.size > 0) {
        const url = URL.createObjectURL(blob);
        setRecordedVideoUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        onNotify("Đã quay xong Video Làm Đẹp! Bạn có thể tải về hoặc làm mịn 60fps.");
      }
    };

    const startTime = performance.now();
    const cssFilter = getLiveCssFilter(liveFilterId, beautyLevel, exposureBias);

    const drawFrame = (now: number) => {
      const elapsedSec = (now - startTime) / 1000;
      rCtx.save();
      rCtx.filter = cssFilter;
      if (cameraReady && videoRef.current && videoRef.current.videoWidth > 0) {
        const video = videoRef.current;
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        let cropW = vw;
        let cropH = vh;
        if (vw / vh > targetAspect) cropW = Math.round(vh * targetAspect);
        else cropH = Math.round(vw / targetAspect);
        const sx = Math.round((vw - cropW) / 2);
        const sy = Math.round((vh - cropH) / 2);
        if (facingMode === "user") {
          rCtx.translate(recCanvas.width, 0);
          rCtx.scale(-1, 1);
        }
        rCtx.drawImage(video, sx, sy, cropW, cropH, 0, 0, recCanvas.width, recCanvas.height);
      } else if (fallbackImg) {
        const zoom = 1 + Math.sin(elapsedSec * 1.4) * 0.04;
        const sw = fallbackImg.naturalWidth || fallbackImg.width;
        const sh = fallbackImg.naturalHeight || fallbackImg.height;
        const sc = Math.max(recCanvas.width / sw, recCanvas.height / sh) * zoom;
        const dw = sw * sc;
        const dh = sh * sc;
        rCtx.drawImage(fallbackImg, (recCanvas.width - dw) / 2, (recCanvas.height - dh) / 2, dw, dh);
      }
      rCtx.restore();

      if (cameraMode === "timestamp") {
        rCtx.save();
        rCtx.fillStyle = "rgba(0,0,0,0.5)";
        rCtx.beginPath();
        rCtx.roundRect(18, recCanvas.height - 54, 196, 36, 10);
        rCtx.fill();
        rCtx.fillStyle = "#fcd34d";
        rCtx.font = '600 14px "JetBrains Mono", monospace';
        rCtx.fillText(nowClock, 30, recCanvas.height - 32);
        rCtx.restore();
      }

      if (recorder.state === "recording") {
        recordRafRef.current = requestAnimationFrame(drawFrame);
      }
    };

    setRecordSeconds(0);
    setIsRecording(true);
    recorder.start(250);
    recordRafRef.current = requestAnimationFrame(drawFrame);

    let sec = 0;
    recordTimerRef.current = window.setInterval(() => {
      sec += 1;
      setRecordSeconds(sec);
      if (sec >= 15) {
        stopLiveBeautyRecording();
      }
    }, 1000);
  };

  const processCapturedSource = async (src: HTMLImageElement | HTMLCanvasElement) => {
    const isFilm = cameraMode === "film";
    const isGlow = cameraMode === "glow";
    const isTimestamp = cameraMode === "timestamp";
    const captureConfig: BeautyConfig = {
      ...DEFAULT_BEAUTY_CONFIG,
      skinSmooth: beautyLevel,
      skinBright: Math.round(beautyLevel * 0.42) + (isGlow ? Math.round(glowIntensity * 0.14) : 0),
      rosyGlow: Math.round(beautyLevel * 0.28) + (isGlow && glowToneId === "peach" ? 12 : 0),
      blemishSoft: Math.round(beautyLevel * 0.55),
      eyeSharp: 42,
      exposure: exposureBias,
      filterId: isFilm && liveFilterId === "original" ? "honey_glow" : liveFilterId,
      filterStrength: liveFilterId === "original" && !isFilm ? 0 : isFilm ? 82 : 72,
      bloom: Math.round(beautyLevel * 0.25) + (isGlow ? 16 : 0),
      grain: isFilm ? 18 : 0,
      effectOverlay: isTimestamp ? "filmdate" : isFilm ? "sunleak" : "none",
      relightMode: isGlow ? "front" : "none",
      relightIntensity: isGlow ? Math.round(glowIntensity * 0.55) : 0,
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

  const captureSingleFrameDataUrl = async (demoIdx = 0): Promise<string | null> => {
    setFlashEffect(true);
    setTimeout(() => setFlashEffect(false), 160);

    let src: HTMLImageElement | HTMLCanvasElement | null = null;
    if (cameraReady && videoRef.current && videoRef.current.videoWidth > 0) {
      const video = videoRef.current;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const targetAspect = 4 / 3;
      let cropW = vw;
      let cropH = vh;
      if (vw / vh > targetAspect) cropW = Math.round(vh * targetAspect);
      else cropH = Math.round(vw / targetAspect);
      const sx = Math.round((vw - cropW) / 2);
      const sy = Math.round((vh - cropH) / 2);

      const snap = document.createElement("canvas");
      snap.width = Math.min(960, cropW);
      snap.height = Math.round(snap.width / targetAspect);
      const ctx = snap.getContext("2d")!;
      if (facingMode === "user") {
        ctx.translate(snap.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, snap.width, snap.height);
      src = snap;
    } else {
      const sample = SAMPLE_ASSETS[demoIdx % SAMPLE_ASSETS.length];
      src = await loadImageElement(sample.url).catch(() => null);
    }

    if (!src) return null;
    const processed = renderBeautyCanvas(
      src,
      {
        ...DEFAULT_BEAUTY_CONFIG,
        skinSmooth: beautyLevel,
        skinBright: Math.round(beautyLevel * 0.4),
        rosyGlow: Math.round(beautyLevel * 0.28),
        eyeSharp: 42,
        filterId: liveFilterId,
        filterStrength: liveFilterId === "original" ? 0 : 72,
      },
      { mode: "export" }
    );
    return canvasToCompactJpeg(processed, 1080, 0.9);
  };

  const runPhotobooth4CutBurst = async () => {
    if (burstRunning) return;
    burstAbortRef.current = false;
    setBurstRunning(true);
    setBurstShots([]);
    const collected: string[] = [];

    try {
      for (let shot = 0; shot < 4; shot++) {
        if (burstAbortRef.current) break;
        const secWait = shot === 0 ? 3 : 2;
        for (let c = secWait; c >= 1; c--) {
          if (burstAbortRef.current) break;
          setCountdown(c);
          await new Promise((r) => setTimeout(r, 850));
        }
        setCountdown(0);
        if (burstAbortRef.current) break;

        const shotUrl = await captureSingleFrameDataUrl(shot);
        if (shotUrl) {
          collected.push(shotUrl);
          setBurstShots([...collected]);
        }
        await new Promise((r) => setTimeout(r, 260));
      }

      if (collected.length === 4 && onOpenPhotobooth) {
        onNotify("Đã chụp xong 4 tấm 4-Cut! Đang ghép dải ảnh...");
        onOpenPhotobooth(collected);
      }
    } finally {
      setCountdown(0);
      setBurstRunning(false);
    }
  };

  const handleTriggerCapture = () => {
    if (countdown > 0 || burstRunning) return;
    if (captureKind === "video" && cameraMode !== "photobooth") {
      void startLiveBeautyRecording();
      return;
    }
    if (cameraMode === "photobooth") {
      void runPhotobooth4CutBurst();
      return;
    }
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
    <div className="max-w-5xl mx-auto grid grid-cols-1 landscape:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] gap-4 lg:gap-6 items-start">
      {/* LEFT: Live Pro Squircle Viewfinder / Captured Preview */}
      <div className="w-full max-w-[460px] mx-auto space-y-3 min-w-0">
        {/* Compact 5-Mode Pro Camera Switcher */}
        {!capturedUrl && (
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#111115] border border-zinc-800/80 overflow-x-auto no-scrollbar">
            {CAMERA_MODES.map((m) => {
              const Icon = m.icon;
              const active = cameraMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    burstAbortRef.current = true;
                    setBurstRunning(false);
                    setBurstShots([]);
                    setCameraMode(m.id);
                    if (m.id === "film") setLiveFilterId("honey_glow");
                  }}
                  className={`flex-1 min-w-fit h-8 px-2.5 rounded-xl text-[11px] font-medium flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                    active
                      ? "bg-rose-500 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Luminous Screen Glow Softbox Wrapper when cameraMode === "glow" */}
        <div
          className={`transition-all duration-200 ${
            cameraMode === "glow" && !capturedUrl ? "p-4 sm:p-5 rounded-[44px]" : ""
          }`}
          style={
            cameraMode === "glow" && !capturedUrl
              ? {
                  backgroundColor: activeGlowTone.color,
                  boxShadow: `0 0 ${Math.round(glowIntensity * 0.65)}px ${activeGlowTone.glow}, inset 0 0 24px rgba(255,255,255,0.85)`,
                }
              : undefined
          }
        >
        {/* Squircle Viewfinder Frame */}
        <div
          onClick={(e) => {
            if (capturedUrl || recordedVideoUrl) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const nx = Math.max(12, Math.min(88, ((e.clientX - rect.left) / rect.width) * 100));
            const ny = Math.max(14, Math.min(86, ((e.clientY - rect.top) / rect.height) * 100));
            setFocusReticle((prev) => ({ x: nx, y: ny, locked: prev?.locked ?? false }));
          }}
          className={`relative w-full overflow-hidden rounded-[32px] bg-[#111115] border border-zinc-800 shadow-2xl shadow-black/60 ${
            ratio === "1:1" ? "aspect-square" : "aspect-[3/4]"
          }`}
        >
          {recordedVideoUrl ? (
            <>
              <video
                src={recordedVideoUrl}
                controls
                autoPlay
                loop
                playsInline
                className="w-full h-full object-cover bg-black"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  URL.revokeObjectURL(recordedVideoUrl);
                  setRecordedVideoUrl(null);
                }}
                className="absolute top-4 right-4 w-11 h-11 rounded-full bg-zinc-950/75 backdrop-blur-md text-white flex items-center justify-center hover:bg-zinc-900 transition-colors"
                aria-label="Quay lại"
              >
                <X className="w-5 h-5" />
              </button>
            </>
          ) : capturedUrl ? (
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
                style={{ filter: getLiveCssFilter(liveFilterId, beautyLevel, exposureBias) }}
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
                      onClick={(e) => {
                        e.stopPropagation();
                        uploadInputRef.current?.click();
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors"
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>Chọn Ảnh Máy</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        executeShutter();
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-xs font-semibold text-white transition-colors"
                    >
                      Chụp Thử Ngay
                    </button>
                  </div>
                </div>
              )}

              {/* Pose Guide SVG Silhouette Overlay */}
              <PoseGuideOverlay pose={poseGuide} />

              {/* Tap-to-Focus & Exposure Reticle */}
              {focusReticle && (
                <div
                  className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center gap-1"
                  style={{ left: `${focusReticle.x}%`, top: `${focusReticle.y}%` }}
                >
                  <div
                    className={`w-14 h-14 rounded-xl border-2 transition-all ${
                      focusReticle.locked
                        ? "border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.5)]"
                        : "border-amber-300/90"
                    }`}
                  />
                  <span className="px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-mono-nums text-amber-300">
                    {focusReticle.locked ? "AE/AF KHÓA" : `EV ${exposureBias >= 0 ? "+" : ""}${(exposureBias / 10).toFixed(1)}`}
                  </span>
                </div>
              )}

              {/* Subtle Top Viewfinder Controls */}
              <div
                className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRatio((r) => (r === "1:1" ? "3:4" : "1:1"))}
                    className="min-h-[36px] px-2.5 rounded-full bg-zinc-950/65 backdrop-blur-md text-xs font-mono-nums font-medium text-zinc-100 hover:bg-zinc-950/85 transition-colors"
                  >
                    {ratio}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const idx = POSE_GUIDES.findIndex((p) => p.id === poseGuide);
                      setPoseGuide(POSE_GUIDES[(idx + 1) % POSE_GUIDES.length].id);
                    }}
                    className={`min-h-[36px] px-2.5 rounded-full backdrop-blur-md text-xs font-medium flex items-center gap-1 transition-colors ${
                      poseGuide !== "none"
                        ? "bg-rose-500/85 text-white"
                        : "bg-zinc-950/65 text-zinc-100 hover:bg-zinc-950/85"
                    }`}
                    title="Gợi ý tạo dáng"
                  >
                    <PersonStanding className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{poseGuide === "none" ? "Tạo dáng" : activePoseMeta.label}</span>
                  </button>
                </div>

                {isRecording ? (
                  <div className="px-3 py-1.5 rounded-full bg-rose-600/90 text-white text-xs font-mono-nums font-semibold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                    <span>REC 00:{String(recordSeconds).padStart(2, "0")}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTimerSec((t) => (t === 0 ? 3 : t === 3 ? 5 : 0))}
                      className="min-h-[36px] px-2.5 rounded-full bg-zinc-950/65 backdrop-blur-md text-xs font-medium text-zinc-100 flex items-center gap-1 hover:bg-zinc-950/85 transition-colors"
                    >
                      <Timer className="w-3.5 h-3.5" />
                      <span className="font-mono-nums">{timerSec === 0 ? "Tắt" : `${timerSec}s`}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFacingMode((m) => (m === "user" ? "environment" : "user"))}
                      className="min-h-[36px] min-w-[36px] rounded-full bg-zinc-950/65 backdrop-blur-md text-zinc-100 flex items-center justify-center hover:bg-zinc-950/85 transition-colors"
                      aria-label="Đổi camera trước sau"
                    >
                      <FlipHorizontal2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Live Timestamp HUD when cameraMode === "timestamp" */}
              {cameraMode === "timestamp" && (
                <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between pointer-events-none">
                  <div className="px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-sm border border-white/15">
                    <div className="font-mono-nums text-xs font-semibold text-amber-300 tracking-wide">
                      {nowClock}
                    </div>
                    <div className="text-[10px] text-zinc-200 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-2.5 h-2.5 text-rose-400" />
                      <span>{locationLabel}</span>
                    </div>
                  </div>
                </div>
              )}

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
        </div>

        {/* Live 4-Cut Auto-Burst Mini Filmstrip */}
        {!capturedUrl && cameraMode === "photobooth" && (
          <div className="p-2 rounded-2xl bg-[#111115] border border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between text-[11px] px-1">
              <span className="text-zinc-200 font-semibold">
                {burstRunning
                  ? `Đang chụp liên hoàn (${burstShots.length}/4)...`
                  : "Chụp 4-Cut Tự Động (nhấn nút chụp để đếm ngược 4 tấm)"}
              </span>
              {onOpenPhotobooth && (
                <button
                  type="button"
                  onClick={() => onOpenPhotobooth(burstShots.length > 0 ? burstShots : undefined)}
                  className="text-rose-400 hover:text-rose-300 font-semibold whitespace-nowrap ml-2"
                >
                  Ghép ngay
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[0, 1, 2, 3].map((slot) => (
                <div
                  key={slot}
                  className="aspect-[4/3] rounded-lg bg-zinc-900 border border-zinc-800 overflow-hidden flex items-center justify-center"
                >
                  {burstShots[slot] ? (
                    <img
                      src={burstShots[slot]}
                      alt={`Tấm ${slot + 1}`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[11px] font-mono-nums text-zinc-600">0{slot + 1}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Thumb-Zone Shutter Controls (when live) */}
        {!capturedUrl && !recordedVideoUrl && (
          <div className="space-y-3.5">
            {/* Photo / Live Beauty Video Switch */}
            {cameraMode !== "photobooth" && (
              <div className="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => setCaptureKind("photo")}
                  className={`h-7 px-3 rounded-full text-[11px] font-semibold transition-colors ${
                    captureKind === "photo"
                      ? "bg-zinc-100 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Chụp Ảnh
                </button>
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => setCaptureKind("video")}
                  className={`h-7 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                    captureKind === "video"
                      ? "bg-rose-500 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Video className="w-3 h-3" />
                  <span>Quay Làm Đẹp</span>
                </button>
              </div>
            )}

            {/* Horizontal Live Filter Carousel */}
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

              {/* Main Shutter / Record Ring */}
              <button
                type="button"
                onClick={handleTriggerCapture}
                className={`w-20 h-20 rounded-full p-1.5 border-[3.5px] flex items-center justify-center active:scale-95 transition-transform ${
                  captureKind === "video" && cameraMode !== "photobooth"
                    ? "border-rose-500"
                    : "border-rose-500"
                }`}
                aria-label={captureKind === "video" ? "Quay video làm đẹp" : "Chụp ảnh ngay"}
              >
                {captureKind === "video" && cameraMode !== "photobooth" ? (
                  isRecording ? (
                    <span className="w-8 h-8 rounded-lg bg-rose-500 flex items-center justify-center">
                      <Square className="w-4 h-4 fill-white text-white" />
                    </span>
                  ) : (
                    <span className="w-full h-full rounded-full bg-rose-500 hover:bg-rose-400 transition-colors" />
                  )
                ) : (
                  <span className="w-full h-full rounded-full bg-white hover:bg-zinc-100 transition-colors" />
                )}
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

      {/* RIGHT: Live Beauty Tuning OR Recorded Video OR Post-Capture Composer */}
      <div className="w-full min-w-0 rounded-2xl bg-[#111115] border border-zinc-800/80 p-4 sm:p-5 space-y-4">
        {recordedVideoUrl ? (
          <div className="space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-100">
                Video Làm Đẹp Đã Sẵn Sàng
              </h2>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Video đã áp sẵn mịn da &amp; bộ lọc màu trực tiếp. Bạn có thể tải về ngay hoặc chuyển sang Xưởng Video 60fps để xóa phông Bokeh!
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(recordedVideoUrl, `lumasnap-beauty-cam-${Date.now()}.webm`)
                }
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Tải Video Xuống</span>
              </button>
              {onSendVideoToStudio && (
                <button
                  type="button"
                  onClick={() => onSendVideoToStudio(recordedVideoUrl)}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  <Film className="w-4 h-4 text-rose-400" />
                  <span>Làm Đẹp &amp; Bokeh 60fps</span>
                </button>
              )}
            </div>
          </div>
        ) : !capturedUrl ? (
          <>
            <div>
              <h2 className="font-display text-base sm:text-lg font-semibold text-zinc-100">
                {cameraMode === "glow"
                  ? "Camera Phát Sáng (Đèn Màn Hình)"
                  : cameraMode === "film"
                  ? "Camera Màu Film 35mm"
                  : cameraMode === "timestamp"
                  ? "Camera Ghi Thời Gian & Địa Điểm"
                  : cameraMode === "photobooth"
                  ? "Chụp Liên Hoàn 4-Cut Tự Động"
                  : "Camera Chuẩn Sắc Pro"}
              </h2>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                {cameraMode === "glow"
                  ? "Biến viền màn hình thành đèn softbox phát sáng dịu mắt, chụp selfie sáng trong kể cả trong phòng tối."
                  : cameraMode === "film"
                  ? "Tự động áp chất phim ấm, hạt mịn điện ảnh và vệt nắng rò tự nhiên ngay khi bấm chụp."
                  : cameraMode === "timestamp"
                  ? "Tự động đóng dấu ngày giờ & địa điểm trực tiếp lên ảnh, lưu nhanh vào Nhật ký hành trình."
                  : cameraMode === "photobooth"
                  ? "Bấm nút chụp 1 lần, máy tự đếm ngược chụp liền 4 biểu cảm rồi tự động ghép thành dải ảnh Photobooth 4-Cut sắc nét!"
                  : "Chạm vào khung hình để lấy nét & khóa sáng, bật gợi ý tạo dáng hoặc quay video làm đẹp trực tiếp."}
              </p>
            </div>

            {cameraMode === "glow" && (
              <div className="space-y-3 pt-2 border-t border-zinc-800/70">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium">Màu đèn màn hình</span>
                  <span className="text-zinc-400">{activeGlowTone.label}</span>
                </div>
                <div className="flex items-center gap-2">
                  {GLOW_LIGHT_TONES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setGlowToneId(t.id)}
                      title={t.label}
                      className={`w-8 h-8 rounded-full border-2 transition-transform ${
                        glowToneId === t.id ? "border-rose-500 scale-110" : "border-zinc-700"
                      }`}
                      style={{ backgroundColor: t.color }}
                    />
                  ))}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 font-medium">Độ sáng đèn mềm</span>
                    <span className="font-mono-nums text-zinc-400">{glowIntensity}%</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={100}
                    value={glowIntensity}
                    onChange={(e) => setGlowIntensity(Number(e.target.value))}
                    className="studio-slider"
                  />
                </div>
              </div>
            )}

            {/* Pose Guide Selector */}
            <div className="space-y-2 pt-2 border-t border-zinc-800/70">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300 font-medium flex items-center gap-1.5">
                  <PersonStanding className="w-3.5 h-3.5 text-rose-400" />
                  <span>Gợi ý tạo dáng trực tiếp</span>
                </span>
                <span className="text-[11px] text-zinc-400">{activePoseMeta.label}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {POSE_GUIDES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPoseGuide(p.id)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border transition-colors ${
                      poseGuide === p.id
                        ? "bg-rose-500 text-white border-rose-500"
                        : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {poseGuide !== "none" && (
                <p className="text-[11px] text-zinc-400 leading-relaxed">{activePoseMeta.tip}</p>
              )}
            </div>

            {/* Tap-to-Focus & Exposure Lock Slider */}
            <div className="space-y-2 pt-2 border-t border-zinc-800/70">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300 font-medium flex items-center gap-1.5">
                  <Focus className="w-3.5 h-3.5 text-amber-400" />
                  <span>Bù sáng &amp; Khóa phơi sáng (EV)</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFocusReticle((prev) => ({
                      x: prev?.x ?? 50,
                      y: prev?.y ?? 45,
                      locked: !(prev?.locked ?? false),
                    }))
                  }
                  className={`h-6 px-2 rounded-md text-[10px] font-semibold flex items-center gap-1 border transition-colors ${
                    focusReticle?.locked
                      ? "bg-amber-500/20 border-amber-400/60 text-amber-300"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {focusReticle?.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  <span>{focusReticle?.locked ? "Đã khóa AE/AF" : "Khóa sáng"}</span>
                </button>
              </div>
              <input
                type="range"
                min={-30}
                max={30}
                value={exposureBias}
                onChange={(e) => setExposureBias(Number(e.target.value))}
                className="studio-slider"
              />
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
