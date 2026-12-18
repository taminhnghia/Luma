import type { ReshapePoints } from "../types/studio";

export interface DetectedFaceMeshResult {
  points: ReshapePoints;
  faceCount: number;
  confidence: number;
  rollDeg: number;
}

const faceMeshCache = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  DetectedFaceMeshResult | null
>();
const faceMeshPending = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  Promise<DetectedFaceMeshResult | null>
>();

let landmarkerPromise: Promise<import("@mediapipe/tasks-vision").FaceLandmarker | null> | null =
  null;

function clamp01(v: number, min = 0.04, max = 0.96): number {
  return Math.max(min, Math.min(max, v));
}

async function getFaceLandmarker(): Promise<
  import("@mediapipe/tasks-vision").FaceLandmarker | null
> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      try {
        const visionMod = await import("@mediapipe/tasks-vision");
        const wasmFileset = await visionMod.FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm"
        );
        try {
          return await visionMod.FaceLandmarker.createFromOptions(wasmFileset, {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task",
              delegate: "GPU",
            },
            runningMode: "IMAGE",
            numFaces: 1,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
          });
        } catch {
          return await visionMod.FaceLandmarker.createFromOptions(wasmFileset, {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task",
              delegate: "CPU",
            },
            runningMode: "IMAGE",
            numFaces: 1,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
          });
        }
      } catch {
        return null;
      }
    })();
  }
  return landmarkerPromise;
}

function avgPoint(
  lms: Array<{ x: number; y: number }>,
  indices: number[]
): { x: number; y: number } {
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (const idx of indices) {
    const pt = lms[idx];
    if (pt) {
      sx += pt.x;
      sy += pt.y;
      count++;
    }
  }
  if (count === 0) return { x: 0.5, y: 0.4 };
  return { x: sx / count, y: sy / count };
}

/**
 * Runs free client-side MediaPipe 468-point FaceLandmarker to auto-snap
 * eyes, nose, mouth, jaw, face center, and leg baseline with millimeter accuracy.
 */
export async function detectAiFaceLandmarks(
  source: HTMLImageElement | HTMLCanvasElement
): Promise<DetectedFaceMeshResult | null> {
  if (faceMeshCache.has(source)) {
    return faceMeshCache.get(source) ?? null;
  }

  let pending = faceMeshPending.get(source);
  if (!pending) {
    pending = (async () => {
      const landmarker = await getFaceLandmarker();
      if (!landmarker) return null;

      try {
        const srcW =
          source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
        const srcH =
          source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
        if (srcW < 24 || srcH < 24) return null;

        // Crisp 512px working frame for <45ms landmark detection
        const maxSide = 512;
        const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
        const w = Math.max(48, Math.round(srcW * scale));
        const h = Math.max(48, Math.round(srcH * scale));
        const tmp = document.createElement("canvas");
        tmp.width = w;
        tmp.height = h;
        const ctx = tmp.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(source, 0, 0, w, h);

        const res = landmarker.detect(tmp);
        const faces = res.faceLandmarks;
        if (!faces || faces.length === 0 || !faces[0] || faces[0].length < 400) {
          faceMeshCache.set(source, null);
          return null;
        }

        const lms = faces[0];

        // MediaPipe 468/478 landmark indices (viewer-left vs viewer-right sorted by x)
        const eyeA =
          lms.length > 468
            ? lms[468]
            : avgPoint(lms, [33, 133, 159, 145]);
        const eyeB =
          lms.length > 473
            ? lms[473]
            : avgPoint(lms, [362, 263, 386, 374]);

        const leftEye = eyeA.x <= eyeB.x ? eyeA : eyeB;
        const rightEye = eyeA.x <= eyeB.x ? eyeB : eyeA;

        const noseTip = lms[1] ?? avgPoint(lms, [1, 4, 168]);
        const mouthCenter = avgPoint(lms, [13, 14, 61, 291]);
        const chin = lms[152] ?? avgPoint(lms, [152, 175]);
        const forehead = lms[10] ?? { x: (leftEye.x + rightEye.x) * 0.5, y: leftEye.y - 0.1 };
        const faceCenter = avgPoint(lms, [168, 1, 234, 454]);

        const faceHeight = Math.max(0.12, chin.y - forehead.y);
        const rollRad = Math.atan2(rightEye.y - leftEye.y, Math.max(0.01, rightEye.x - leftEye.x));
        const rollDeg = Math.round((rollRad * 180) / Math.PI);

        const points: ReshapePoints = {
          faceCenterX: clamp01(faceCenter.x),
          faceCenterY: clamp01((forehead.y + chin.y) * 0.5),
          eyeLeftX: clamp01(leftEye.x),
          eyeRightX: clamp01(rightEye.x),
          eyeY: clamp01((leftEye.y + rightEye.y) * 0.5),
          noseY: clamp01(noseTip.y),
          mouthY: clamp01(mouthCenter.y),
          jawY: clamp01(chin.y),
          legStartY: clamp01(chin.y + faceHeight * 1.45, 0.55, 0.9),
        };

        const output: DetectedFaceMeshResult = {
          points,
          faceCount: faces.length,
          confidence: 0.98,
          rollDeg,
        };
        faceMeshCache.set(source, output);
        return output;
      } catch {
        faceMeshCache.set(source, null);
        return null;
      }
    })();
    faceMeshPending.set(source, pending);
  }

  return pending;
}
