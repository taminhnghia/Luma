import type { VideoAspectRatio, VideoAudioTrack, VideoExportConfig, VideoResolution } from "../types/studio";

export interface VideoDimensions {
  width: number;
  height: number;
  label: string;
}

export function getVideoDimensions(
  aspectRatio: VideoAspectRatio,
  resolution: VideoResolution
): VideoDimensions {
  const is2K = resolution === "2k";
  switch (aspectRatio) {
    case "9:16":
      return is2K
        ? { width: 1440, height: 2560, label: "1440 × 2560 · 2K Dọc" }
        : { width: 1080, height: 1920, label: "1080 × 1920 · Full HD Dọc" };
    case "4:5":
      return is2K
        ? { width: 1440, height: 1800, label: "1440 × 1800 · 2K Chân Dung" }
        : { width: 1080, height: 1350, label: "1080 × 1350 · Full HD Chân Dung" };
    case "1:1":
      return is2K
        ? { width: 1440, height: 1440, label: "1440 × 1440 · 2K Vuông" }
        : { width: 1080, height: 1080, label: "1080 × 1080 · Full HD Vuông" };
    case "16:9":
      return is2K
        ? { width: 2560, height: 1440, label: "2560 × 1440 · 2K Màn Rộng" }
        : { width: 1920, height: 1080, label: "1920 × 1080 · Full HD" };
  }
}

export interface VideoCodecSelection {
  mimeType: string;
  ext: "mp4" | "webm";
  label: string;
}

export function pickBestVideoCodec(): VideoCodecSelection {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "video/webm", ext: "webm", label: "WebM" };
  }
  const candidates: VideoCodecSelection[] = [
    { mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4", label: "MP4 H.264" },
    { mimeType: "video/mp4;codecs=avc1.42E01E", ext: "mp4", label: "MP4 H.264" },
    { mimeType: "video/mp4", ext: "mp4", label: "MP4" },
    { mimeType: "video/webm;codecs=vp9,opus", ext: "webm", label: "WebM VP9 HD" },
    { mimeType: "video/webm;codecs=vp9", ext: "webm", label: "WebM VP9 HD" },
    { mimeType: "video/webm;codecs=vp8,opus", ext: "webm", label: "WebM VP8" },
    { mimeType: "video/webm", ext: "webm", label: "WebM" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: "video/webm", ext: "webm", label: "WebM" };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement | undefined,
  w: number,
  h: number,
  scale = 1,
  offsetX = 0,
  offsetY = 0
): void {
  if (!img) return;
  const srcW = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const srcH = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
  if (!srcW || !srcH) return;

  const baseScale = Math.max(w / srcW, h / srcH) * scale;
  const drawW = srcW * baseScale;
  const drawH = srcH * baseScale;
  const dx = (w - drawW) / 2 + offsetX;
  const dy = (h - drawH) / 2 + offsetY;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export interface VideoRenderSources {
  editedCanvas: HTMLCanvasElement;
  originalCanvas: HTMLCanvasElement;
  slideshowFrames?: Array<HTMLImageElement | HTMLCanvasElement>;
}

/**
 * Renders a single high-precision video frame at normalized progress t ∈ [0, 1].
 * Used both for real-time 60fps canvas preview and full-resolution HD/2K MediaRecorder export!
 */
export function renderVideoReelFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rawT: number,
  sources: VideoRenderSources,
  config: VideoExportConfig
): void {
  const t = Number.isFinite(rawT) ? Math.max(0, Math.min(1, rawT)) : 0;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#09090b";
  ctx.fillRect(0, 0, w, h);

  const minSide = Math.min(w, h);
  const style = config.motionStyle;

  if (style === "beforeAfter") {
    const zoom = 1.02 + Math.sin(t * Math.PI) * 0.04;
    // Draw edited (After) full frame
    drawCoverImage(ctx, sources.editedCanvas, w, h, zoom, 0, 0);

    // Smooth oscillating split wipe: starts 80% -> sweeps to 15% -> holds -> sweeps back smoothly
    const wipeWave = 0.5 + 0.42 * Math.cos(t * Math.PI * 2);
    const splitX = Math.round(w * wipeWave);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, h);
    ctx.clip();
    drawCoverImage(ctx, sources.originalCanvas, w, h, zoom, 0, 0);
    ctx.restore();

    // Crisp luminous divider line
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = Math.max(2, Math.round(minSide * 0.0038));
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, h);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Minimal clean Before / After labels
    const labelSize = Math.max(18, Math.round(minSide * 0.032));
    ctx.font = `600 ${labelSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = "middle";
    const topY = Math.round(h * 0.085);

    if (splitX > w * 0.2) {
      ctx.fillStyle = "rgba(9, 9, 11, 0.62)";
      roundRect(ctx, Math.round(w * 0.05), topY - labelSize * 0.85, labelSize * 4.2, labelSize * 1.7, labelSize * 0.85);
      ctx.fill();
      ctx.fillStyle = "#e4e4e7";
      ctx.textAlign = "center";
      ctx.fillText("Ảnh Gốc", Math.round(w * 0.05) + labelSize * 2.1, topY + 1);
    }
    if (splitX < w * 0.8) {
      const boxW = labelSize * 5.8;
      const rx = w - Math.round(w * 0.05) - boxW;
      ctx.fillStyle = "rgba(244, 63, 94, 0.86)";
      roundRect(ctx, rx, topY - labelSize * 0.85, boxW, labelSize * 1.7, labelSize * 0.85);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.fillText("LumaSnap HD", rx + boxW / 2, topY + 1);
    }
  } else if (style === "kenburns") {
    const eased = easeInOutCubic(t);
    const scale = 1.02 + eased * 0.14;
    const dx = (eased - 0.5) * w * 0.05;
    const dy = (0.5 - eased) * h * 0.03;
    drawCoverImage(ctx, sources.editedCanvas, w, h, scale, dx, dy);
  } else if (style === "parallax") {
    const breath = 1.06 + Math.sin(t * Math.PI * 2) * 0.045;
    const dx = Math.sin(t * Math.PI * 2) * w * 0.028;
    const dy = Math.cos(t * Math.PI * 2) * h * 0.018;
    drawCoverImage(ctx, sources.editedCanvas, w, h, breath, dx, dy);

    // Delicate drifting specular dust
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 16; i++) {
      const px = ((i * 0.173 + t * (0.12 + (i % 3) * 0.05)) % 1.1 - 0.05) * w;
      const py = ((i * 0.291 - t * (0.18 + (i % 4) * 0.04) + 2) % 1.1 - 0.05) * h;
      const r = minSide * (0.005 + (i % 4) * 0.004);
      const alpha = 0.18 + 0.22 * Math.sin(t * Math.PI * 4 + i);
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * 2.2);
      g.addColorStop(0, `rgba(255, 240, 220, ${alpha.toFixed(2)})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (style === "beatFlash") {
    // 4 crisp beats across the loop
    const beatPhase = (t * 4) % 1;
    const kick = Math.exp(-beatPhase * 7.5);
    const scale = 1.03 + kick * 0.09 + t * 0.04;
    drawCoverImage(ctx, sources.editedCanvas, w, h, scale, 0, 0);

    if (kick > 0.12) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = `rgba(255, 248, 242, ${(kick * 0.28).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  } else if (style === "bokehDream") {
    const scale = 1.04 + easeInOutCubic(t) * 0.09;
    drawCoverImage(ctx, sources.editedCanvas, w, h, scale, 0, 0);

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const palette = [
      "rgba(253, 164, 175,",
      "rgba(254, 240, 138,",
      "rgba(255, 226, 173,",
      "rgba(249, 168, 212,",
    ];
    for (let i = 0; i < 12; i++) {
      const cx = (0.1 + ((i * 0.23 + Math.sin(t * Math.PI * 2 + i) * 0.06) % 0.85)) * w;
      const cy = ((1.15 - ((t * 0.45 + i * 0.13) % 1.3)) % 1.3) * h;
      const rad = minSide * (0.045 + (i % 4) * 0.025);
      const pulse = 0.22 + 0.14 * Math.sin(t * Math.PI * 2 + i * 1.4);
      const grad = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
      grad.addColorStop(0, `${palette[i % palette.length]} ${pulse.toFixed(2)})`);
      grad.addColorStop(0.7, `${palette[i % palette.length]} ${(pulse * 0.25).toFixed(2)})`);
      grad.addColorStop(1, `${palette[i % palette.length]} 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (style === "polaroidDrop") {
    // Blurred darkroom backdrop from the photo itself
    ctx.save();
    ctx.filter = `blur(${Math.round(minSide * 0.04)}px) brightness(0.45)`;
    drawCoverImage(ctx, sources.editedCanvas, w, h, 1.15, 0, 0);
    ctx.filter = "none";
    ctx.restore();

    const enter = Math.min(1, t / 0.28);
    const easedEnter = easeInOutCubic(enter);
    const floatY = Math.sin(t * Math.PI * 2) * minSide * 0.015;
    const tilt = (1 - easedEnter) * -0.14 + Math.sin(t * Math.PI * 2) * 0.025;

    const cardW = minSide * 0.78;
    const pad = cardW * 0.055;
    const imgW = cardW - pad * 2;
    const imgH = imgW * 1.12;
    const cardH = imgH + pad + cardW * 0.18;

    ctx.save();
    ctx.translate(w / 2, h * 0.48 + (1 - easedEnter) * h * 0.25 + floatY);
    ctx.rotate(tilt);
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = Math.round(minSide * 0.05);
    ctx.shadowOffsetY = Math.round(minSide * 0.025);

    ctx.fillStyle = "#faf8f5";
    roundRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, Math.round(minSide * 0.018));
    ctx.fill();
    ctx.shadowBlur = 0;

    // Inner photo
    ctx.save();
    ctx.beginPath();
    ctx.rect(-imgW / 2, -cardH / 2 + pad, imgW, imgH);
    ctx.clip();
    const sW = sources.editedCanvas.width;
    const sH = sources.editedCanvas.height;
    const sc = Math.max(imgW / sW, imgH / sH) * (1.0 + t * 0.05);
    ctx.drawImage(
      sources.editedCanvas,
      -(sW * sc) / 2,
      -cardH / 2 + pad + (imgH - sH * sc) / 2,
      sW * sc,
      sH * sc
    );
    ctx.restore();

    // Handwritten-feel footer caption
    const title = config.captionText.trim() || "LumaSnap Moment";
    ctx.fillStyle = "#18181b";
    ctx.font = `600 ${Math.max(18, Math.round(cardW * 0.052))}px "Outfit", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, 0, -cardH / 2 + pad + imgH + cardW * 0.095, imgW);
    ctx.restore();
  } else if (style === "slideshow") {
    const frames =
      sources.slideshowFrames && sources.slideshowFrames.length > 0
        ? sources.slideshowFrames.filter(Boolean)
        : [sources.editedCanvas];
    const count = frames.length;
    if (count > 0) {
      const seg = Math.max(0, t) * count;
      const idx = Math.max(0, Math.min(count - 1, Math.floor(seg)));
      const nextIdx = (idx + 1) % count;
      const localT = Math.max(0, Math.min(1, seg - idx));

      const scaleA = 1.03 + localT * 0.1;
      drawCoverImage(ctx, frames[idx], w, h, scaleA, 0, 0);

      // Smooth crossfade during last 22% of each slide
      if (count > 1 && localT > 0.78) {
        const fade = easeInOutCubic((localT - 0.78) / 0.22);
        ctx.save();
        ctx.globalAlpha = fade;
        drawCoverImage(ctx, frames[nextIdx], w, h, 1.03, 0, 0);
        ctx.restore();
      }
    }
  } else if (style === "infiniteZoom") {
    // Seamless multi-layer nested Infinite Zoom tunnel (60fps)
    const frames =
      sources.slideshowFrames && sources.slideshowFrames.length > 0
        ? sources.slideshowFrames.filter(Boolean)
        : [sources.editedCanvas];
    const count = frames.length;
    const totalCycles = Math.max(2, count);
    const cyclePos = t * totalCycles;
    const baseIdx = Math.floor(cyclePos);
    const frac = cyclePos - baseIdx;
    const smoothFrac = easeInOutCubic(frac);

    // Outer full-bleed background frame zooming gently outward
    const outerImg = frames[baseIdx % count];
    const outerScale = 1.0 + smoothFrac * 1.45;
    drawCoverImage(ctx, outerImg, w, h, outerScale, 0, 0);

    // Nested inner layers expanding seamlessly from center
    const layers = 3;
    for (let l = 1; l <= layers; l++) {
      const layerImg = frames[(baseIdx + l) % count];
      const progress = Math.pow(0.42, l - smoothFrac);
      const lw = w * progress;
      const lh = h * progress;
      const lx = (w - lw) / 2;
      const ly = (h - lh) / 2;
      const radius = Math.max(6, Math.round(minSide * 0.025 * progress));

      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, (progress - 0.05) * 4.5));
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = Math.round(minSide * 0.04 * progress);

      ctx.beginPath();
      roundRect(ctx, lx, ly, lw, lh, radius);
      ctx.clip();

      const sW = "naturalWidth" in layerImg ? layerImg.naturalWidth || layerImg.width : layerImg.width;
      const sH = "naturalHeight" in layerImg ? layerImg.naturalHeight || layerImg.height : layerImg.height;
      const sc = Math.max(lw / sW, lh / sH);
      const dw = sW * sc;
      const dh = sH * sc;
      ctx.drawImage(layerImg, lx + (lw - dw) / 2, ly + (lh - dh) / 2, dw, dh);

      // Subtle luminous border separating nested frames
      ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
      ctx.lineWidth = Math.max(1.5, Math.round(minSide * 0.004 * progress));
      roundRect(ctx, lx, ly, lw, lh, radius);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Optional bottom caption overlay (skip for polaroidDrop where it's already printed on the card)
  const cap = config.captionText.trim();
  if (cap && style !== "polaroidDrop") {
    const fontSize = Math.max(22, Math.round(minSide * 0.04));
    ctx.save();
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    const measured = Math.min(w * 0.82, ctx.measureText(cap).width);
    const padX = Math.round(fontSize * 0.9);
    const padY = Math.round(fontSize * 0.5);
    const bw = measured + padX * 2;
    const bh = fontSize + padY * 2;
    const bx = (w - bw) / 2;
    const by = h - bh - Math.round(h * 0.075);

    ctx.fillStyle = "rgba(9, 9, 11, 0.7)";
    roundRect(ctx, bx, by, bw, bh, Math.round(bh * 0.5));
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(cap, w / 2, by + bh / 2 + 1, w * 0.82);
    ctx.restore();
  }

  // Optional crisp analog date stamp
  if (config.showDateStamp) {
    const now = new Date();
    const stamp = `'${String(now.getFullYear()).slice(-2)} ${String(now.getMonth() + 1).padStart(2, "0")} ${String(now.getDate()).padStart(2, "0")}`;
    const size = Math.max(20, Math.round(minSide * 0.033));
    ctx.save();
    ctx.font = `600 ${size}px "JetBrains Mono", monospace`;
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.shadowColor = "rgba(255, 90, 0, 0.72)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "#ff9f43";
    ctx.fillText(stamp, w - Math.round(w * 0.055), h - Math.round(h * 0.032));
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Generates a subtle, warm real-time ambient audio stream via Web Audio API
 * to mux seamlessly into the exported social video reel.
 */
function createAmbientAudioStream(
  track: VideoAudioTrack,
  durationSec: number
): { stream: MediaStream; stop: () => void } | null {
  if (track === "none" || typeof AudioContext === "undefined") return null;

  const audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();
  const master = audioCtx.createGain();
  master.gain.setValueAtTime(0.001, audioCtx.currentTime);
  master.gain.linearRampToValueAtTime(0.24, audioCtx.currentTime + 0.35);
  master.gain.setValueAtTime(0.24, audioCtx.currentTime + Math.max(0.5, durationSec - 0.5));
  master.gain.linearRampToValueAtTime(0.001, audioCtx.currentTime + durationSec);
  master.connect(dest);

  const chords =
    track === "lofi"
      ? [
          [261.63, 329.63, 392.0, 493.88], // Cmaj7
          [220.0, 261.63, 329.63, 392.0],  // Am7
          [174.61, 220.0, 261.63, 329.63], // Fmaj7
          [196.0, 246.94, 293.66, 392.0],  // G6
        ]
      : track === "sparkle"
      ? [
          [293.66, 369.99, 440.0, 554.37], // Dmaj7
          [246.94, 293.66, 369.99, 440.0], // Bm7
          [196.0, 246.94, 293.66, 369.99], // Gmaj7
          [220.0, 277.18, 329.63, 440.0],  // A
        ]
      : [
          [130.81, 261.63, 329.63, 392.0], // Pulse C
          [146.83, 293.66, 349.23, 440.0], // Dm
          [164.81, 329.63, 392.0, 493.88], // Em
          [174.61, 349.23, 440.0, 523.25], // F
        ];

  const startTime = audioCtx.currentTime;
  const stepSec = Math.max(1.0, durationSec / 4);

  chords.forEach((notes, idx) => {
    const t0 = startTime + idx * stepSec;
    if (t0 >= startTime + durationSec) return;
    const tEnd = Math.min(startTime + durationSec, t0 + stepSec + 0.15);

    notes.forEach((freq, nIdx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = track === "pulse" ? (nIdx === 0 ? "triangle" : "sine") : "sine";
      osc.frequency.setValueAtTime(freq, t0);

      const noteStart = track === "sparkle" ? t0 + nIdx * 0.08 : t0;
      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.linearRampToValueAtTime(0.14 / notes.length, noteStart + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, tEnd);

      osc.connect(gain);
      gain.connect(master);
      osc.start(noteStart);
      osc.stop(tEnd + 0.05);
    });
  });

  return {
    stream: dest.stream,
    stop: () => {
      try {
        audioCtx.close();
      } catch {
        // ignore close errors
      }
    },
  };
}

export interface ExportVideoResult {
  blob: Blob;
  url: string;
  filename: string;
  mimeType: string;
  codecLabel: string;
  width: number;
  height: number;
  sizeBytes: number;
}

/**
 * Exports a crisp, high-bitrate HD/2K social video reel using Canvas captureStream + MediaRecorder.
 */
export async function exportSocialVideoReel(
  sources: VideoRenderSources,
  config: VideoExportConfig,
  onProgress?: (pct: number) => void
): Promise<ExportVideoResult> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Trình duyệt hiện tại không hỗ trợ ghi video MediaRecorder.");
  }

  const dims = getVideoDimensions(config.aspectRatio, config.resolution);
  const codec = pickBestVideoCodec();

  const canvas = document.createElement("canvas");
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext("2d")!;

  const videoStream = canvas.captureStream(config.fps);
  const audioBundle = createAmbientAudioStream(config.audioTrack, config.durationSec);

  const combinedStream = new MediaStream();
  videoStream.getVideoTracks().forEach((tr) => combinedStream.addTrack(tr));
  if (audioBundle) {
    audioBundle.stream.getAudioTracks().forEach((tr) => combinedStream.addTrack(tr));
  }

  const videoBitsPerSecond = Math.round(config.bitrateMbps * 1_000_000);
  const recorder = new MediaRecorder(combinedStream, {
    mimeType: codec.mimeType,
    videoBitsPerSecond,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const durationMs = config.durationSec * 1000;

  return new Promise<ExportVideoResult>((resolve, reject) => {
    let rafId = 0;
    let finished = false;

    recorder.onerror = () => {
      finished = true;
      cancelAnimationFrame(rafId);
      audioBundle?.stop();
      reject(new Error("Quá trình xuất video gặp lỗi mã hóa."));
    };

    recorder.onstop = () => {
      finished = true;
      cancelAnimationFrame(rafId);
      audioBundle?.stop();
      videoStream.getTracks().forEach((tr) => tr.stop());

      const blob = new Blob(chunks, { type: codec.mimeType });
      const url = URL.createObjectURL(blob);
      const ratioTag = config.aspectRatio.replace(":", "x");
      const filename = `lumasnap-reel-${config.motionStyle}-${ratioTag}-${config.resolution}-${config.fps}fps.${codec.ext}`;
      onProgress?.(100);
      resolve({
        blob,
        url,
        filename,
        mimeType: codec.mimeType,
        codecLabel: codec.label,
        width: dims.width,
        height: dims.height,
        sizeBytes: blob.size,
      });
    };

    // Draw first frame before starting recorder so frame 0 is crystal clear
    renderVideoReelFrame(ctx, dims.width, dims.height, 0, sources, config);
    recorder.start(120);
    const startTs = performance.now();

    const tick = (now: number) => {
      if (finished) return;
      const elapsed = Math.max(0, now - startTs);
      const t = Math.max(0, Math.min(1, elapsed / durationMs));
      renderVideoReelFrame(ctx, dims.width, dims.height, t, sources, config);
      onProgress?.(Math.min(99, Math.round(t * 100)));

      if (elapsed >= durationMs) {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}

export function triggerFileDownload(url: string, filename: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function shareOrDownloadBlob(
  blob: Blob,
  filename: string,
  title: string
): Promise<"shared" | "downloaded"> {
  const file = new File([blob], filename, { type: blob.type });
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title,
        text: "Tạo bằng LumaSnap Studio",
      });
      return "shared";
    } catch {
      // User dismissed share sheet -> fallback cleanly without error
    }
  }
  const url = URL.createObjectURL(blob);
  triggerFileDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
  return "downloaded";
}
