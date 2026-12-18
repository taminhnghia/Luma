import type { ReshapeConfig } from "../types/studio";

export function hasActiveReshape(reshape?: ReshapeConfig): boolean {
  if (!reshape) return false;
  return (
    reshape.vLineJaw > 0 ||
    reshape.noseSlim > 0 ||
    reshape.eyeEnlarge > 0 ||
    reshape.lipPlump > 0 ||
    reshape.legStretch > 0
  );
}

/**
 * High-speed single-pass inverse warp with bilinear interpolation for multi-point
 * facial sculpting (V-line jaw, nose slimming, eye enlargement, lip plumping)
 * and lower-body leg elongation anchored to user-draggable landmark pins.
 */
export function applyMultiPointReshape(
  canvas: HTMLCanvasElement,
  reshape?: ReshapeConfig
): void {
  if (!reshape || !hasActiveReshape(reshape)) return;

  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;

  const srcImg = ctx.getImageData(0, 0, w, h);
  const dstImg = ctx.createImageData(w, h);
  const src = srcImg.data;
  const dst = dstImg.data;

  const p = reshape.points;
  const minSide = Math.min(w, h);

  // Anchor coordinates in pixels
  const faceCx = p.faceCenterX * w;
  const eyeLx = p.eyeLeftX * w;
  const eyeRx = p.eyeRightX * w;
  const eyeY = p.eyeY * h;
  const noseY = p.noseY * h;
  const mouthY = p.mouthY * h;
  const jawY = p.jawY * h;
  const legStartY = p.legStartY * h;

  // Derived adaptive anatomical scale from eye distance so warps fit any portrait crop
  const eyeDist = Math.max(minSide * 0.08, Math.abs(eyeRx - eyeLx));
  const eyeRad = eyeDist * 0.44;
  const eyeRadSq = eyeRad * eyeRad;

  const noseRx = eyeDist * 0.46;
  const noseRy = eyeDist * 0.56;

  const lipRx = eyeDist * 0.48;
  const lipRy = eyeDist * 0.28;

  const jawOffsetX = eyeDist * 0.86;
  const jawLx = faceCx - jawOffsetX;
  const jawRx = faceCx + jawOffsetX;
  const jawRad = eyeDist * 1.05;
  const jawRadSq = jawRad * jawRad;

  // Calibrated natural strength factors
  const vLineAmt = (reshape.vLineJaw / 100) * 0.24;
  const noseAmt = (reshape.noseSlim / 100) * 0.22;
  const eyeAmt = (reshape.eyeEnlarge / 100) * 0.26;
  const lipAmt = (reshape.lipPlump / 100) * 0.22;
  const legAmt = (reshape.legStretch / 100) * 0.19; // elongates lower frame up to ~19%

  const maxX = w - 1.001;
  const maxY = h - 1.001;

  for (let y = 0; y < h; y++) {
    // 1. Lower-body vertical leg elongation (compresses source y smoothly below legStartY)
    let baseSy = y;
    if (legAmt > 0 && y > legStartY && h - legStartY > 12) {
      const span = h - legStartY;
      const t = (y - legStartY) / span; // 0..1
      // Smooth ease-in stretch so waist transition has zero seam
      const ease = t * t * (3 - 2 * t);
      baseSy = y - ease * legAmt * span * 0.55;
    }

    const dyEye = y - eyeY;
    const dyEyeSq = dyEye * dyEye;
    const checkEyes = eyeAmt > 0 && dyEyeSq < eyeRadSq;

    const dyNose = (y - noseY) / noseRy;
    const dyNoseSq = dyNose * dyNose;
    const checkNose = noseAmt > 0 && dyNoseSq < 1;

    const dyLip = (y - mouthY) / lipRy;
    const dyLipSq = dyLip * dyLip;
    const checkLip = lipAmt > 0 && dyLipSq < 1;

    const dyJaw = y - jawY;
    const dyJawSq = dyJaw * dyJaw;
    const checkJaw = vLineAmt > 0 && dyJawSq < jawRadSq;

    const rowOffset = y * w;

    for (let x = 0; x < w; x++) {
      let sx = x;
      let sy = baseSy;

      // 2. V-line jawline sculpting (pulls outer left & right cheek/jaw gently inward toward chin)
      if (checkJaw) {
        const dxL = x - jawLx;
        const dSqL = dxL * dxL + dyJawSq;
        if (dSqL < jawRadSq) {
          const f = 1 - dSqL / jawRadSq;
          const push = f * f * vLineAmt * jawRad * 0.42;
          // Inverse mapping: pull source outward so rendered pixel shifts inward toward faceCx
          sx -= push;
          sy -= push * 0.16;
        }
        const dxR = x - jawRx;
        const dSqR = dxR * dxR + dyJawSq;
        if (dSqR < jawRadSq) {
          const f = 1 - dSqR / jawRadSq;
          const push = f * f * vLineAmt * jawRad * 0.42;
          sx += push;
          sy -= push * 0.16;
        }
      }

      // 3. Nose slimming (horizontal pinch toward nose bridge centerline)
      if (checkNose) {
        const dxN = (x - faceCx) / noseRx;
        const distSqN = dxN * dxN + dyNoseSq;
        if (distSqN < 1) {
          const f = (1 - distSqN) * (1 - distSqN);
          sx += (x - faceCx) * noseAmt * f;
        }
      }

      // 4. Subtle natural eye enlargement (outward spherical magnification)
      if (checkEyes) {
        const dxEL = x - eyeLx;
        const dSqEL = dxEL * dxEL + dyEyeSq;
        if (dSqEL < eyeRadSq) {
          const norm = 1 - Math.sqrt(dSqEL) / eyeRad;
          const scale = 1 - eyeAmt * norm * norm;
          sx = eyeLx + dxEL * scale;
          sy = eyeY + dyEye * scale;
        } else {
          const dxER = x - eyeRx;
          const dSqER = dxER * dxER + dyEyeSq;
          if (dSqER < eyeRadSq) {
            const norm = 1 - Math.sqrt(dSqER) / eyeRad;
            const scale = 1 - eyeAmt * norm * norm;
            sx = eyeRx + dxER * scale;
            sy = eyeY + dyEye * scale;
          }
        }
      }

      // 5. Lip plumping (gentle vertical fullness expansion)
      if (checkLip) {
        const dxLip = (x - faceCx) / lipRx;
        const dSqLip = dxLip * dxLip + dyLipSq;
        if (dSqLip < 1) {
          const f = (1 - dSqLip) * (1 - dSqLip);
          sy -= (y - mouthY) * lipAmt * f;
        }
      }

      const dstIdx = (rowOffset + x) * 4;

      // Fast copy when untouched
      if (sx === x && sy === y) {
        dst[dstIdx] = src[dstIdx];
        dst[dstIdx + 1] = src[dstIdx + 1];
        dst[dstIdx + 2] = src[dstIdx + 2];
        dst[dstIdx + 3] = src[dstIdx + 3];
        continue;
      }

      // Bilinear interpolation for silky-smooth anti-aliased contours
      const csx = sx < 0 ? 0 : sx > maxX ? maxX : sx;
      const csy = sy < 0 ? 0 : sy > maxY ? maxY : sy;
      const x0 = csx | 0;
      const y0 = csy | 0;
      const fx = csx - x0;
      const fy = csy - y0;
      const invFx = 1 - fx;
      const invFy = 1 - fy;

      const i00 = (y0 * w + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + w * 4;
      const i11 = i01 + 4;

      const w00 = invFx * invFy;
      const w10 = fx * invFy;
      const w01 = invFx * fy;
      const w11 = fx * fy;

      dst[dstIdx] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
      dst[dstIdx + 1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
      dst[dstIdx + 2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
      dst[dstIdx + 3] = 255;
    }
  }

  ctx.putImageData(dstImg, 0, 0);
}
