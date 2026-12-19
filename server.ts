import "dotenv/config";
import crypto from "crypto";
import express, { type Request, type Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_VOICES = new Set(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]);
const ALLOWED_LANGUAGES = new Set([
  "ko-KR",
  "en-US",
  "en-GB",
  "ja-JP",
  "zh-CN",
  "es-ES",
  "fr-FR",
  "de-DE",
]);

type SingleTtsModel = "gemini-3.8-flash-lite-tts" | "gemini-3.8-flash-tts";
const SINGLE_TTS_MODELS: SingleTtsModel[] = [
  "gemini-3.8-flash-lite-tts",
  "gemini-3.8-flash-tts",
];

// Dedicated v1beta client required for Gemini 3.8 TTS models
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Server-side LRU cache so repeated previews or passages consume 0 API quota
interface CachedAudioEntry {
  audioBase64: string;
  mimeType: string;
  model: string;
  createdAt: number;
}
const MAX_SERVER_CACHE_ENTRIES = 60;
const serverAudioCache = new Map<string, CachedAudioEntry>();
const serverInFlight = new Map<string, Promise<CachedAudioEntry>>();

// Track per-model 429 cooldowns so fallback to the other free-tier model is instant
const modelCooldownUntil = new Map<SingleTtsModel, number>();

function makeCacheKey(voice: string, language: string, style: string, text: string): string {
  return crypto
    .createHash("sha256")
    .update(`${voice}|${language}|${style}|${text}`)
    .digest("hex");
}

function getCachedAudio(key: string): CachedAudioEntry | null {
  const hit = serverAudioCache.get(key);
  if (!hit) return null;
  // Refresh LRU recency
  serverAudioCache.delete(key);
  serverAudioCache.set(key, hit);
  return hit;
}

function setCachedAudio(key: string, entry: CachedAudioEntry): void {
  if (serverAudioCache.size >= MAX_SERVER_CACHE_ENTRIES) {
    const oldestKey = serverAudioCache.keys().next().value;
    if (oldestKey) serverAudioCache.delete(oldestKey);
  }
  serverAudioCache.set(key, entry);
}

interface GeminiApiErrorLike {
  status?: number;
  code?: number;
  message?: string;
}

function getErrorStatus(err: unknown): number {
  if (typeof err === "object" && err !== null) {
    const e = err as GeminiApiErrorLike;
    if (typeof e.status === "number") return e.status;
    if (typeof e.code === "number") return e.code;
  }
  return 500;
}

function isQuotaExceededError(err: unknown): boolean {
  const status = getErrorStatus(err);
  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  return (
    status === 429 ||
    rawMessage.includes("RESOURCE_EXHAUSTED") ||
    rawMessage.includes("Rate limit exceeded")
  );
}

function parseRetryDurationMs(rawMessage: string): number {
  // e.g. "Please retry in 5h57m26s" or "Please retry in 42s"
  const match = rawMessage.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (!match) return 10 * 60 * 1000; // default 10 min cooldown
  const h = Number(match[1] ?? 0);
  const m = Number(match[2] ?? 0);
  const s = Number(match[3] ?? 0);
  const totalMs = ((h * 60 + m) * 60 + s) * 1000;
  // Cap cooldown check at 30 minutes so we re-probe periodically if quota refreshes earlier
  return totalMs > 0 ? Math.min(totalMs, 30 * 60 * 1000) : 10 * 60 * 1000;
}

function formatRetryHint(rawMessage: string): string {
  const match = rawMessage.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (!match) return "";
  const h = Number(match[1] ?? 0);
  const m = Number(match[2] ?? 0);
  const s = Math.ceil(Number(match[3] ?? 0));
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}시간`);
  if (m > 0) parts.push(`${m}분`);
  if (h === 0 && m === 0 && s > 0) parts.push(`${s}초`);
  return parts.length > 0 ? ` (약 ${parts.join(" ")} 후 무료 한도 초기화)` : "";
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const status = getErrorStatus(err);
  const rawMessage =
    err instanceof Error ? err.message : "음성 합성 중 예기치 않은 오류가 발생했습니다.";

  if (
    status === 401 ||
    status === 403 ||
    rawMessage.includes("API_KEY_INVALID") ||
    rawMessage.includes("PERMISSION_DENIED")
  ) {
    return {
      status: 403,
      message:
        "Gemini API 키 인증에 실패했습니다. AI Studio의 Settings > Secrets 패널에서 GEMINI_API_KEY 설정을 확인해 주세요.",
    };
  }
  if (isQuotaExceededError(err)) {
    const retryHint = formatRetryHint(rawMessage);
    return {
      status: 429,
      message: `오늘의 무료 AI 음성 요청 한도를 모두 사용했습니다${retryHint}. 무료 브라우저 음성으로 전환해 계속 들을 수 있습니다.`,
    };
  }
  if (status === 400) {
    return {
      status: 400,
      message: `요청 형식이 올바르지 않습니다: ${rawMessage}`,
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
  };
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = getErrorStatus(err);
      const retryable = status === 500 || status === 502 || status === 503 || status === 504;
      if (!retryable || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 400 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

/**
 * Synthesizes single-speaker speech with automatic fallback between
 * `gemini-3.8-flash-lite-tts` and `gemini-3.8-flash-tts`, plus server-side
 * caching & in-flight deduplication to maximize Free Tier mileage.
 */
async function synthesizeSingleWithFallback(params: {
  text: string;
  voice: string;
  language: string;
  style: string;
}): Promise<CachedAudioEntry> {
  const { text, voice, language, style } = params;
  const cacheKey = makeCacheKey(voice, language, style, text);

  const cached = getCachedAudio(cacheKey);
  if (cached) {
    return cached;
  }

  const pending = serverInFlight.get(cacheKey);
  if (pending) {
    return pending;
  }

  const runPromise = (async (): Promise<CachedAudioEntry> => {
    const now = Date.now();
    // Order models so non-cooled-down models are tried first (avoids 30s wait on exhausted model)
    const availableModels = SINGLE_TTS_MODELS.filter(
      (m) => (modelCooldownUntil.get(m) ?? 0) <= now,
    );
    const cooledDownModels = SINGLE_TTS_MODELS.filter(
      (m) => (modelCooldownUntil.get(m) ?? 0) > now,
    );
    const orderedModels = [...availableModels, ...cooledDownModels];

    const inputBlock: Record<string, unknown> = {
      type: "text",
      text,
    };
    if (style) {
      inputBlock.annotations = [
        {
          type: "speech_metadata",
          style,
        },
      ];
    }

    let lastError: unknown = null;

    for (const model of orderedModels) {
      try {
        const interaction = await withRetry(() =>
          audioAi.interactions.create({
            model,
            input: [inputBlock],
            response_format: { type: "audio" },
            generation_config: {
              speech_config: [
                {
                  language,
                  voice,
                },
              ],
            },
            store: false,
          } as unknown as Parameters<typeof audioAi.interactions.create>[0]),
        );

        const audio = (
          interaction as { output_audio?: { data?: string; mime_type?: string } }
        ).output_audio;

        if (!audio?.data) {
          throw new Error("모델에서 오디오 데이터가 반환되지 않았습니다.");
        }

        // Clear any cooldown on success
        modelCooldownUntil.delete(model);

        const entry: CachedAudioEntry = {
          audioBase64: audio.data,
          mimeType: audio.mime_type || "audio/wav",
          model,
          createdAt: Date.now(),
        };
        setCachedAudio(cacheKey, entry);
        return entry;
      } catch (err) {
        lastError = err;
        if (isQuotaExceededError(err)) {
          const msg = err instanceof Error ? err.message : "";
          modelCooldownUntil.set(model, Date.now() + parseRetryDurationMs(msg));
          // Immediately fall through to try the next available TTS model
          continue;
        }
        throw err;
      }
    }

    throw lastError ?? new Error("음성 합성에 실패했습니다.");
  })();

  serverInFlight.set(cacheKey, runPromise);
  try {
    return await runPromise;
  } finally {
    serverInFlight.delete(cacheKey);
  }
}

function sanitizeVoice(voice: unknown): string {
  if (typeof voice === "string" && ALLOWED_VOICES.has(voice)) {
    return voice;
  }
  return "Kore";
}

function sanitizeLanguage(language: unknown): string {
  if (typeof language === "string" && ALLOWED_LANGUAGES.has(language)) {
    return language;
  }
  return "ko-KR";
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

const PREVIEW_SAMPLES: Record<string, Record<string, string>> = {
  "ko-KR": {
    Kore: "안녕하세요. 차분하고 또렷한 목소리로 책을 읽어드리는 코레입니다. 오늘 밤에도 별이 바람에 스치웁니다.",
    Puck: "반갑습니다! 밝고 경쾌한 에너지로 이야기를 들려드리는 퍽 목소리입니다.",
    Charon: "깊은 울림과 안정감 있는 어조로 이야기에 무게감을 더하는 카론입니다.",
    Fenrir: "선명하고 담백한 전달력으로 문장을 또렷하게 읽어드리는 펜리르입니다.",
    Zephyr: "부드럽고 따뜻한 호흡으로 편안한 낭독을 들려드리는 제피르입니다.",
  },
  "en-US": {
    Kore: "Hello, I am Kore. Clear, balanced, and composed for calm audiobook narration.",
    Puck: "Hey there! I am Puck—bright, upbeat, and ready for engaging storytelling.",
    Charon: "Welcome. I am Charon, bringing a resonant and steady tone to your books.",
    Fenrir: "Hi, I am Fenrir. Crisp, confident delivery designed for clear narration.",
    Zephyr: "Hello, I am Zephyr. A warm and gentle voice crafted for cozy storytelling.",
  },
  "ja-JP": {
    Kore: "こんにちは。落ち着いた明瞭な声で本を朗読するコレです。",
    Puck: "こんにちは！明るく軽快なトーンで物語をお届けするパックです。",
    Charon: "深みのある落ち着いた響きで、物語に説得力を添えるカロンです。",
    Fenrir: "力強くはっきりとした発声で、文章を明瞭に届けるフェンリルです。",
    Zephyr: "やわらかく温かみのある声で、心地よい朗読をお届けするゼファーです。",
  },
};

function getPreviewSentence(voice: string, language: string): string {
  const byLang = PREVIEW_SAMPLES[language];
  if (byLang && byLang[voice]) {
    return byLang[voice];
  }
  if (language.startsWith("ko")) return PREVIEW_SAMPLES["ko-KR"][voice] ?? PREVIEW_SAMPLES["ko-KR"].Kore;
  if (language.startsWith("ja")) return PREVIEW_SAMPLES["ja-JP"][voice] ?? PREVIEW_SAMPLES["ja-JP"].Kore;
  return PREVIEW_SAMPLES["en-US"][voice] ?? PREVIEW_SAMPLES["en-US"].Kore;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // 1. Single-speaker unary WAV synthesis with automatic free-tier model fallback & caching
  app.post("/api/tts/single", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(403).json({
          error:
            "GEMINI_API_KEY가 설정되어 있지 않습니다. Settings > Secrets 패널에서 API 키를 설정해 주세요.",
        });
        return;
      }

      const text = sanitizeText(req.body?.text, 5000);
      if (!text) {
        res.status(400).json({ error: "음성으로 변환할 텍스트를 입력해 주세요." });
        return;
      }

      const voice = sanitizeVoice(req.body?.voice);
      const language = sanitizeLanguage(req.body?.language);
      const style = sanitizeText(req.body?.style, 240);

      const result = await synthesizeSingleWithFallback({
        text,
        voice,
        language,
        style,
      });

      res.json({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        model: result.model,
        voice,
        language,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Single-speaker real-time streaming PCM via SSE (with fallback model selection)
  app.post("/api/tts/stream", async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(403).json({
        error:
          "GEMINI_API_KEY가 설정되어 있지 않습니다. Settings > Secrets 패널에서 API 키를 설정해 주세요.",
      });
      return;
    }

    const text = sanitizeText(req.body?.text, 5000);
    if (!text) {
      res.status(400).json({ error: "음성으로 변환할 텍스트를 입력해 주세요." });
      return;
    }

    const voice = sanitizeVoice(req.body?.voice);
    const language = sanitizeLanguage(req.body?.language);
    const style = sanitizeText(req.body?.style, 240);

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const inputBlock: Record<string, unknown> = {
      type: "text",
      text,
    };
    if (style) {
      inputBlock.annotations = [
        {
          type: "speech_metadata",
          style,
        },
      ];
    }

    const now = Date.now();
    const chosenModel: SingleTtsModel =
      (modelCooldownUntil.get("gemini-3.8-flash-lite-tts") ?? 0) > now
        ? "gemini-3.8-flash-tts"
        : "gemini-3.8-flash-lite-tts";

    try {
      const stream = (await audioAi.interactions.create({
        model: chosenModel,
        input: [inputBlock],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language,
              voice,
            },
          ],
        },
        stream: true,
        store: false,
      } as unknown as Parameters<typeof audioAi.interactions.create>[0])) as unknown as AsyncIterable<{
        event_type?: string;
        delta?: { type?: string; data?: string };
      }>;

      let chunkCount = 0;
      for await (const event of stream) {
        if (res.writableEnded) break;
        if (event.event_type === "step.delta" && event.delta?.type === "audio" && event.delta.data) {
          chunkCount += 1;
          res.write(`data: ${JSON.stringify({ type: "chunk", data: event.delta.data })}\n\n`);
        }
      }

      if (!res.writableEnded) {
        if (chunkCount === 0) {
          res.write(
            `data: ${JSON.stringify({
              type: "error",
              message: "스트리밍 오디오 청크가 수신되지 않았습니다.",
            })}\n\n`,
          );
        } else {
          res.write(`data: ${JSON.stringify({ type: "done", chunks: chunkCount })}\n\n`);
        }
        res.end();
      }
    } catch (err) {
      if (isQuotaExceededError(err)) {
        const msg = err instanceof Error ? err.message : "";
        modelCooldownUntil.set(chosenModel, Date.now() + parseRetryDurationMs(msg));
      }
      const formatted = formatGeminiError(err);
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: "error", message: formatted.message })}\n\n`);
        res.end();
      }
    }
  });

  // 3. Multi-speaker dialogue / podcast synthesis (gemini-3.8-flash-tts)
  app.post("/api/tts/dialogue", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(403).json({
          error:
            "GEMINI_API_KEY가 설정되어 있지 않습니다. Settings > Secrets 패널에서 API 키를 설정해 주세요.",
        });
        return;
      }

      const rawSpeakers = Array.isArray(req.body?.speakers) ? req.body.speakers : [];
      const rawLines = Array.isArray(req.body?.lines) ? req.body.lines : [];

      if (rawSpeakers.length < 1 || rawSpeakers.length > 6) {
        res.status(400).json({ error: "화자는 1명 이상 6명 이하로 설정해 주세요." });
        return;
      }

      const speakers = rawSpeakers
        .map((s: Record<string, unknown>, idx: number) => ({
          speaker: sanitizeText(s?.name, 40) || `화자 ${idx + 1}`,
          voice: sanitizeVoice(s?.voice),
          defaultStyle: sanitizeText(s?.style, 200),
        }))
        .filter((s: { speaker: string }) => s.speaker.length > 0);

      const speakerStyleMap = new Map<string, string>(
        speakers.map((s: { speaker: string; defaultStyle: string }) => [s.speaker, s.defaultStyle]),
      );

      const validLines = rawLines
        .slice(0, 40)
        .map((line: Record<string, unknown>) => {
          const speaker = sanitizeText(line?.speaker, 40) || speakers[0].speaker;
          const text = sanitizeText(line?.text, 1000);
          const style = sanitizeText(line?.style, 200) || speakerStyleMap.get(speaker) || "";
          return { speaker, text, style };
        })
        .filter((line: { text: string }) => line.text.length > 0);

      if (validLines.length === 0) {
        res.status(400).json({ error: "최소 한 줄 이상의 대사를 입력해 주세요." });
        return;
      }

      const inputBlocks = validLines.map((line: { speaker: string; text: string; style: string }) => {
        const annotation: Record<string, string> = {
          type: "speech_metadata",
          speaker: line.speaker,
        };
        if (line.style) {
          annotation.style = line.style;
        }
        return {
          type: "text",
          text: `${line.speaker}: ${line.text}`,
          annotations: [annotation],
        };
      });

      const interaction = await withRetry(() =>
        audioAi.interactions.create({
          model: "gemini-3.8-flash-tts",
          input: inputBlocks,
          response_format: { type: "audio" },
          generation_config: {
            speech_config: {
              speakers: speakers.map((s: { speaker: string; voice: string }) => ({
                speaker: s.speaker,
                voice: s.voice,
              })),
            },
          },
          store: false,
        } as unknown as Parameters<typeof audioAi.interactions.create>[0]),
      );

      const audio = (interaction as { output_audio?: { data?: string; mime_type?: string } }).output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "멀티 화자 오디오 데이터가 반환되지 않았습니다." });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
        model: "gemini-3.8-flash-tts",
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Quick voice preview endpoint (cached & dual-model fallback)
  app.post("/api/tts/preview", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(403).json({
          error:
            "GEMINI_API_KEY가 설정되어 있지 않습니다. Settings > Secrets 패널에서 API 키를 설정해 주세요.",
        });
        return;
      }

      const voice = sanitizeVoice(req.body?.voice);
      const language = sanitizeLanguage(req.body?.language);
      const text = getPreviewSentence(voice, language);

      const result = await synthesizeSingleWithFallback({
        text,
        voice,
        language,
        style: "Natural, warm Korean studio audiobook narrator",
      });

      res.json({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        model: result.model,
        text,
        voice,
        language,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Nangdok Seojae server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
