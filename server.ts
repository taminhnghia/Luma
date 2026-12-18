import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

// Sliding-window rate limiter for AI endpoints (25 req / min / IP)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 25;
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (rateBuckets.get(key) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_MAX) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    rateBuckets.set(key, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 1000) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => ts <= cutoff)) rateBuckets.delete(k);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Thiếu cấu hình GEMINI_API_KEY trên máy chủ.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { "User-Agent": "aistudio-build" },
    },
  });
}

function parseBase64DataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

const VALID_FILTER_IDS = [
  "original",
  "seoul_dew",
  "peach_milk",
  "tokyo_soft",
  "porcelain",
  "rose_quartz",
  "honey_glow",
  "creamy_latte",
  "sakura_mist",
  "velvet_matte",
  "golden_hour",
  "fuji_classic",
  "kodak_portra",
  "retro_ccd",
  "y2k_dream",
  "night_clear",
  "city_amber",
  "polaroid_warm",
  "matcha_film",
  "mono_leica",
];

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === "number" && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "10mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "LumaSnap Studio" });
  });

  // Ultra-fast AI Beauty & Retouch Recipe + Locket/Setlog Captions using gemini-4-hydrogen
  app.post("/api/ai/beauty-analyze", async (req, res) => {
    const clientIp = req.ip || "unknown";
    const rl = checkRateLimit(`beauty:${clientIp}`);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSec} giây.`,
      });
      return;
    }

    try {
      const { imageDataUrl, styleGoal } = req.body as {
        imageDataUrl?: string;
        styleGoal?: string;
      };

      if (!imageDataUrl || typeof imageDataUrl !== "string") {
        res.status(400).json({ error: "Cần cung cấp dữ liệu ảnh hợp lệ." });
        return;
      }

      const parsed = parseBase64DataUrl(imageDataUrl);
      if (!parsed) {
        res.status(400).json({ error: "Định dạng ảnh không được hỗ trợ (cần JPEG, PNG hoặc WebP)." });
        return;
      }

      const ai = getGeminiClient();
      const goalHint =
        typeof styleGoal === "string" && styleGoal.trim().length > 0
          ? styleGoal.trim().slice(0, 140)
          : "tự nhiên, da mịn trong veo, sáng đẹp sắc nét";

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "Bạn là chuyên gia retouch chân dung & nhiếp ảnh di động của LumaSnap Studio. Hãy phân tích nhanh ảnh người dùng tải lên (ánh sáng, tông da, độ nét, bối cảnh) và đề xuất bộ thông số làm đẹp cân bằng tự nhiên, không bị giả, cùng 3 caption ngắn tiếng Việt cực cuốn để lưu nhật ký khoảnh khắc.",
        input: [
          {
            type: "image",
            mime_type: parsed.mimeType,
            data: parsed.data,
          },
          {
            type: "text",
            text: `Phong cách mong muốn: ${goalHint}. Hãy chọn filterId phù hợp nhất trong danh sách: ${VALID_FILTER_IDS.join(", ")}. Trả về JSON đúng schema.`,
          },
        ],
        generation_config: {
          thinking_level: "low",
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              summaryVi: {
                type: "string",
                description: "Nhận xét ngắn gọn 1-2 câu bằng tiếng Việt về ánh sáng, độ nét và lý do chọn công thức.",
              },
              recipeNameVi: {
                type: "string",
                description: "Tên ngắn cho công thức AI (2-4 từ tiếng Việt, ví dụ: 'Trong Veo Nắng Sớm').",
              },
              filterId: {
                type: "string",
                description: "Một trong các filterId hợp lệ được cung cấp.",
              },
              filterStrength: { type: "integer", description: "0 đến 100" },
              skinSmooth: { type: "integer", description: "Độ làm mịn da tự nhiên 0 đến 90" },
              skinBright: { type: "integer", description: "Độ sáng da 0 đến 65" },
              rosyGlow: { type: "integer", description: "Độ hồng hào 0 đến 50" },
              blemishSoft: { type: "integer", description: "Làm mờ khuyết điểm 0 đến 75" },
              eyeSharp: { type: "integer", description: "Tăng độ sắc nét mắt & chi tiết 0 đến 85" },
              denoise: { type: "integer", description: "Khử nhiễu ảnh tối 0 đến 65" },
              exposure: { type: "integer", description: "-30 đến 35" },
              contrast: { type: "integer", description: "-20 đến 30" },
              warmth: { type: "integer", description: "-25 đến 25" },
              vibrance: { type: "integer", description: "-15 đến 35" },
              clarity: { type: "integer", description: "0 đến 55" },
              bloom: { type: "integer", description: "Hào quang nhẹ 0 đến 45" },
              superResScale: { type: "integer", description: "1, 2 hoặc 4" },
              moodVi: {
                type: "string",
                description: "1-2 từ cảm xúc ngắn tiếng Việt cho nhật ký ảnh (vd: 'Thư giãn', 'Nắng đẹp', 'Đêm phố', 'Cà phê sáng').",
              },
              captionsVi: {
                type: "array",
                items: { type: "string" },
                description: "Đúng 3 caption ngắn tự nhiên (dưới 12 từ mỗi câu) hợp đăng nhật ký ảnh và mạng xã hội.",
              },
            },
            required: [
              "summaryVi",
              "recipeNameVi",
              "filterId",
              "filterStrength",
              "skinSmooth",
              "skinBright",
              "rosyGlow",
              "blemishSoft",
              "eyeSharp",
              "denoise",
              "exposure",
              "contrast",
              "warmth",
              "vibrance",
              "clarity",
              "bloom",
              "superResScale",
              "moodVi",
              "captionsVi",
            ],
          },
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: "AI chưa trả về kết quả phân tích. Vui lòng thử lại." });
        return;
      }

      const data = JSON.parse(rawText);
      const safeFilterId = VALID_FILTER_IDS.includes(data.filterId) ? data.filterId : "seoul_dew";
      const rawScale = Number(data.superResScale);
      const safeScale = rawScale >= 4 ? 4 : rawScale >= 2 ? 2 : 1;

      res.json({
        summaryVi: String(data.summaryVi || "Đã tối ưu ánh sáng, làn da mịn tự nhiên và tăng độ nét."),
        recipeNameVi: String(data.recipeNameVi || "Làm Đẹp AI Nhanh"),
        moodVi: String(data.moodVi || "Khoảnh khắc"),
        captionsVi: Array.isArray(data.captionsVi)
          ? data.captionsVi.slice(0, 3).map((c: unknown) => String(c))
          : ["Một chút nắng cho ngày nhẹ nhàng", "Lưu lại khoảnh khắc hôm nay", "Mịn màng và trong veo"],
        adjustments: {
          filterId: safeFilterId,
          filterStrength: clampNum(data.filterStrength, 0, 100, 68),
          skinSmooth: clampNum(data.skinSmooth, 0, 100, 48),
          skinBright: clampNum(data.skinBright, 0, 100, 22),
          rosyGlow: clampNum(data.rosyGlow, 0, 100, 16),
          blemishSoft: clampNum(data.blemishSoft, 0, 100, 32),
          eyeSharp: clampNum(data.eyeSharp, 0, 100, 42),
          denoise: clampNum(data.denoise, 0, 100, 18),
          exposure: clampNum(data.exposure, -50, 50, 6),
          contrast: clampNum(data.contrast, -50, 50, 8),
          warmth: clampNum(data.warmth, -50, 50, 4),
          vibrance: clampNum(data.vibrance, -50, 50, 14),
          clarity: clampNum(data.clarity, 0, 100, 24),
          bloom: clampNum(data.bloom, 0, 100, 14),
          superResScale: safeScale,
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi kết nối AI";
      console.error("[/api/ai/beauty-analyze]", msg);
      res.status(500).json({ error: msg });
    }
  });

  // Fast Locket & Setlog Caption Suggestion endpoint
  app.post("/api/ai/caption", async (req, res) => {
    const clientIp = req.ip || "unknown";
    const rl = checkRateLimit(`caption:${clientIp}`);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSec} giây.`,
      });
      return;
    }

    try {
      const { imageDataUrl } = req.body as { imageDataUrl?: string };
      if (!imageDataUrl || typeof imageDataUrl !== "string") {
        res.status(400).json({ error: "Cần cung cấp ảnh để gợi ý chú thích." });
        return;
      }
      const parsed = parseBase64DataUrl(imageDataUrl);
      if (!parsed) {
        res.status(400).json({ error: "Định dạng ảnh không hợp lệ." });
        return;
      }

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "Bạn viết chú thích tiếng Việt siêu tự nhiên, trẻ trung, tinh tế để lưu khoảnh khắc ảnh hàng ngày — không sến, ngắn gọn dưới 10 từ mỗi câu.",
        input: [
          {
            type: "image",
            mime_type: parsed.mimeType,
            data: parsed.data,
          },
          {
            type: "text",
            text: "Gợi ý 3 caption ngắn và 1 nhãn tâm trạng tiếng Việt cho bức ảnh này.",
          },
        ],
        generation_config: {
          thinking_level: "low",
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              moodVi: { type: "string" },
              captionsVi: {
                type: "array",
                items: { type: "string" },
              },
            },
            required: ["moodVi", "captionsVi"],
          },
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: "Không thể tạo chú thích lúc này." });
        return;
      }
      const parsedOut = JSON.parse(rawText);
      res.json({
        moodVi: String(parsedOut.moodVi || "Hôm nay"),
        captionsVi: Array.isArray(parsedOut.captionsVi)
          ? parsedOut.captionsVi.slice(0, 3).map((x: unknown) => String(x))
          : ["Góc nhỏ hôm nay", "Lưu nhanh một chút nắng", "Tâm trạng ổn áp"],
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi gợi ý chú thích";
      console.error("[/api/ai/caption]", msg);
      res.status(500).json({ error: msg });
    }
  });

  // Fast Vietnamese Quote Generator (supports theme and optional background photo)
  app.post("/api/ai/quote", async (req, res) => {
    const clientIp = req.ip || "unknown";
    const rl = checkRateLimit(`quote:${clientIp}`);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSec} giây.`,
      });
      return;
    }

    try {
      const { theme, imageDataUrl } = req.body as {
        theme?: string;
        imageDataUrl?: string;
      };
      const safeTheme =
        typeof theme === "string" && theme.trim().length > 0
          ? theme.trim().slice(0, 80)
          : "chữa lành và bình yên";

      const inputBlocks: Array<
        | { type: "image"; mime_type: string; data: string }
        | { type: "text"; text: string }
      > = [];

      if (imageDataUrl && typeof imageDataUrl === "string") {
        const parsed = parseBase64DataUrl(imageDataUrl);
        if (parsed) {
          inputBlocks.push({
            type: "image",
            mime_type: parsed.mimeType,
            data: parsed.data,
          });
        }
      }

      inputBlocks.push({
        type: "text",
        text: `Hãy sáng tác 4 câu quote tiếng Việt sâu sắc, hiện đại, ngắn gọn (10-24 từ mỗi câu), không sến, theo chủ đề "${safeTheme}"${
          inputBlocks.length > 0 ? " và hài hòa với cảm xúc bức ảnh nền đính kèm" : ""
        }. Kèm tên tác giả ngắn hoặc chữ ký gợi ý.`,
      });

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "Bạn là biên tập viên tạp chí nghệ thuật viết các câu trích dẫn tiếng Việt tinh tế, giàu hình ảnh, súc tích để in lên thẻ ảnh Quote Card.",
        input: inputBlocks,
        generation_config: {
          thinking_level: "low",
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              quotes: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    author: { type: "string" },
                    tag: { type: "string" },
                  },
                  required: ["text", "author", "tag"],
                },
              },
            },
            required: ["quotes"],
          },
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: "Chưa nhận được gợi ý câu trích dẫn." });
        return;
      }

      const parsedOut = JSON.parse(rawText);
      const quotes = Array.isArray(parsedOut.quotes) ? parsedOut.quotes.slice(0, 4) : [];
      res.json({ quotes });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi tạo câu quote AI";
      console.error("[/api/ai/quote]", msg);
      res.status(500).json({ error: msg });
    }
  });

  // FREE AI Hair, Makeup & Style Consultant using gemini-4-hydrogen
  app.post("/api/ai/stylist", async (req, res) => {
    const clientIp = req.ip || "unknown";
    const rl = checkRateLimit(`stylist:${clientIp}`);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSec} giây.`,
      });
      return;
    }

    try {
      const { imageDataUrl } = req.body as { imageDataUrl?: string };
      if (!imageDataUrl || typeof imageDataUrl !== "string") {
        res.status(400).json({ error: "Cần cung cấp ảnh chân dung để AI tư vấn." });
        return;
      }
      const parsed = parseBase64DataUrl(imageDataUrl);
      if (!parsed) {
        res.status(400).json({ error: "Định dạng ảnh không hợp lệ." });
        return;
      }

      const VALID_HAIR = [
        "natural",
        "ash_brown",
        "milk_tea",
        "rose_pink",
        "smoke_gray",
        "wine_red",
        "midnight_blue",
        "platinum_gold",
        "lavender",
      ];
      const VALID_LIP = ["rose", "peach", "terracotta", "cherry", "berry", "coral"];

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "Bạn là chuyên gia tạo mẫu tóc, trang điểm và stylist thời trang chuyên nghiệp của LumaSnap Studio. Hãy phân tích dáng khuôn mặt, tông da (undertone) trong bức ảnh và gợi ý màu tóc, kiểu tóc, tông son, tạo khối và phong cách trang phục/ảnh thẻ phù hợp nhất bằng tiếng Việt tự nhiên, súc tích.",
        input: [
          {
            type: "image",
            mime_type: parsed.mimeType,
            data: parsed.data,
          },
          {
            type: "text",
            text: `Phân tích gương mặt và đề xuất diện mạo hoàn hảo. Chọn recommendedHairTone trong [${VALID_HAIR.join(", ")}], recommendedLipTone trong [${VALID_LIP.join(", ")}], và recommendedFilterId trong [${VALID_FILTER_IDS.join(", ")}]. Trả về JSON đúng schema.`,
          },
        ],
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              faceShapeVi: { type: "string", description: "Dáng mặt ngắn gọn (vd: Trái xoan, Mặt tròn thanh tú)" },
              undertoneVi: { type: "string", description: "Tông da (vd: Tông ấm sáng, Trung tính trong trẻo)" },
              hairAdviceVi: { type: "string", description: "1-2 câu gợi ý kiểu tóc & màu nhuộm hợp nhất." },
              outfitAdviceVi: { type: "string", description: "1-2 câu gợi ý màu trang phục & phông chụp ảnh thẻ/lookbook." },
              recommendedHairTone: { type: "string" },
              recommendedLipTone: { type: "string" },
              recommendedFilterId: { type: "string" },
              hairColorStrength: { type: "integer" },
              hairShine: { type: "integer" },
              lipTint: { type: "integer" },
              rosyGlow: { type: "integer" },
              contour: { type: "integer" },
            },
            required: [
              "faceShapeVi",
              "undertoneVi",
              "hairAdviceVi",
              "outfitAdviceVi",
              "recommendedHairTone",
              "recommendedLipTone",
              "recommendedFilterId",
              "hairColorStrength",
              "hairShine",
              "lipTint",
              "rosyGlow",
              "contour",
            ],
          },
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: "AI Stylist chưa trả về kết quả." });
        return;
      }
      const d = JSON.parse(rawText);
      const hairTone = VALID_HAIR.includes(d.recommendedHairTone)
        ? d.recommendedHairTone
        : "ash_brown";
      const lipTone = VALID_LIP.includes(d.recommendedLipTone) ? d.recommendedLipTone : "rose";
      const filterId = VALID_FILTER_IDS.includes(d.recommendedFilterId)
        ? d.recommendedFilterId
        : "seoul_dew";

      res.json({
        faceShapeVi: String(d.faceShapeVi || "Cân đối thanh tú"),
        undertoneVi: String(d.undertoneVi || "Sáng tự nhiên"),
        hairAdviceVi: String(d.hairAdviceVi || "Tông nâu lạnh hoặc trà sữa giúp tôn làn da sáng mịn."),
        outfitAdviceVi: String(d.outfitAdviceVi || "Sơ mi trắng, kem pastel hoặc vest tối giản rất hợp khung hình."),
        recommendedHairTone: hairTone,
        recommendedLipTone: lipTone,
        recommendedFilterId: filterId,
        adjustments: {
          hairTone,
          hairColorStrength: clampNum(d.hairColorStrength, 25, 78, 52),
          hairShine: clampNum(d.hairShine, 20, 75, 44),
          lipTone,
          lipTint: clampNum(d.lipTint, 20, 65, 38),
          rosyGlow: clampNum(d.rosyGlow, 10, 40, 22),
          contour: clampNum(d.contour, 15, 55, 28),
          filterId,
          filterStrength: 62,
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi AI Stylist";
      console.error("[/api/ai/stylist]", msg);
      res.status(500).json({ error: msg });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath, { index: false }));
    app.get("*", (_req, res) => {
      const htmlPath = path.join(distPath, "index.html");
      if (fs.existsSync(htmlPath)) {
        res.sendFile(htmlPath);
      } else {
        res.status(404).send("Build chưa sẵn sàng.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`LumaSnap Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
