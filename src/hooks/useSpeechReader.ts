import { useCallback, useEffect, useRef, useState } from 'react';
import { getCachedTtsAudioBlob, saveCachedTtsAudioBlob } from '../lib/localDb';
import type { SentenceItem, SleepTimerOption } from '../types/ebook';
import { IS_STATIC_DEPLOY } from '../lib/deployMode';

export type GeminiVoiceId = 'Kore' | 'Zephyr' | 'Charon' | 'Puck' | 'Fenrir';
export type NarrationToneId = 'warm_gentle' | 'calm_audiobook' | 'poetic_soft';

export interface GeminiVoiceOption {
  id: GeminiVoiceId;
  uri: string;
  name: string;
  tagline: string;
}

export const GEMINI_VOICE_OPTIONS: GeminiVoiceOption[] = [
  {
    id: 'Kore',
    uri: 'gemini:Kore',
    name: '코레 (Kore)',
    tagline: '차분하고 또렷한 균형 잡힌 오디오북 톤 · 무료 절약 모드',
  },
  {
    id: 'Zephyr',
    uri: 'gemini:Zephyr',
    name: '제피르 (Zephyr)',
    tagline: '부드럽고 따뜻한 호흡의 편안한 낭독',
  },
  {
    id: 'Charon',
    uri: 'gemini:Charon',
    name: '카론 (Charon)',
    tagline: '깊은 울림과 안정감 있는 차분한 저음',
  },
  {
    id: 'Puck',
    uri: 'gemini:Puck',
    name: '퍽 (Puck)',
    tagline: '밝고 자연스럽게 흐르는 친근한 목소리',
  },
  {
    id: 'Fenrir',
    uri: 'gemini:Fenrir',
    name: '펜리르 (Fenrir)',
    tagline: '선명하고 담백한 전달력의 낭독',
  },
];

export const NARRATION_TONE_OPTIONS: {
  id: NarrationToneId;
  label: string;
  stylePrompt: string;
}[] = [
  {
    id: 'warm_gentle',
    label: '부드럽고 따뜻하게',
    stylePrompt:
      'Warm, gentle, soft Korean audiobook narrator reading calmly with soothing natural breathing and cozy intimacy',
  },
  {
    id: 'calm_audiobook',
    label: '차분한 오디오북',
    stylePrompt:
      'Calm, natural, articulate studio audiobook narrator reading smoothly at a comfortable unhurried pace',
  },
  {
    id: 'poetic_soft',
    label: '서정적·고요하게',
    stylePrompt:
      'Quiet, poetic, tender late-night literary reading voice with gentle pauses and soft warmth',
  },
];

const TONE_STORAGE_KEY = 'nangdok_narration_tone_v1';
const MAX_MEM_CACHE_ENTRIES = 30;
// Bundle up to ~1,600 chars (~25-40 sentences = ~4-5 min audio) into 1 single free API request!
const AI_CHUNK_MAX_CHARS = 1600;
const AI_CHUNK_MAX_SENTENCES = 36;

interface ChunkTimelineSegment {
  sentenceIndex: number;
  startFrac: number;
  endFrac: number;
}

interface AiSpeechChunk {
  startIndex: number;
  endIndex: number;
  chapterIndex: number;
  combinedText: string;
  segments: ChunkTimelineSegment[];
}

interface ActiveLoadedChunk {
  cacheKey: string;
  chunk: AiSpeechChunk;
  audioUrl: string;
}

/**
 * Only returns a GeminiVoiceId when the user explicitly chose a `gemini:*` voice.
 * Empty string '' uses the best free unlimited browser voice.
 */
export function parseGeminiVoiceId(voiceURI: string): GeminiVoiceId | null {
  if (!voiceURI || !voiceURI.startsWith('gemini:')) return null;
  const id = voiceURI.slice('gemini:'.length) as GeminiVoiceId;
  if (GEMINI_VOICE_OPTIONS.some((v) => v.id === id)) return id;
  return 'Kore';
}

export function isKoreanVoice(voice: SpeechSynthesisVoice): boolean {
  const norm = voice.lang.toLowerCase().replace('_', '-');
  return norm.startsWith('ko');
}

export function getBrowserVoiceQualityLabel(voice: SpeechSynthesisVoice): string {
  const name = voice.name.toLowerCase();
  if (
    name.includes('natural') ||
    name.includes('neural') ||
    name.includes('sunhi') ||
    name.includes('injoon') ||
    name.includes('hyunsu') ||
    name.includes('seohyeon') ||
    name.includes('soonbok') ||
    name.includes('yujin')
  ) {
    return '추천 · 자연스러움';
  }
  if (name.includes('google') || name.includes('enhanced') || name.includes('premium')) {
    return '추천 · 부드러움';
  }
  if (name.includes('yuna') || name.includes('sora')) {
    return '부드러움';
  }
  return '';
}

function scoreBrowserVoice(voice: SpeechSynthesisVoice): number {
  const name = voice.name.toLowerCase();
  let score = 0;

  if (
    name.includes('natural') ||
    name.includes('neural') ||
    name.includes('online (natural)')
  ) {
    score += 30;
  }
  if (
    name.includes('sunhi') ||
    name.includes('hyunsu') ||
    name.includes('injoon') ||
    name.includes('seohyeon') ||
    name.includes('yujin')
  ) {
    score += 24;
  }
  if (name.includes('google')) {
    score += 18;
  }
  if (name.includes('enhanced') || name.includes('premium')) {
    score += 16;
  }
  if (name.includes('yuna') || name.includes('sora')) {
    score += 12;
  }
  if (name.includes('heami')) {
    score += 5;
  }
  if (
    name.includes('espeak') ||
    name.includes('eloquence') ||
    name.includes('compact') ||
    name.includes('albert') ||
    name.includes('zarvox')
  ) {
    score -= 25;
  }
  if (voice.default) score += 1;
  return score;
}

function sortBrowserVoices(rawVoices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return [...rawVoices].sort((a, b) => {
    const aKo = isKoreanVoice(a);
    const bKo = isKoreanVoice(b);
    if (aKo !== bKo) return aKo ? -1 : 1;

    const diff = scoreBrowserVoice(b) - scoreBrowserVoice(a);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
}

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/\(\s*[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF\s·]+\s*\)/g, '')
    .replace(/[•·※◆■□▪▫]/g, ', ')
    .replace(/\.{2,}|…/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTextForBrowserSpeech(text: string): string {
  return cleanTextForSpeech(text)
    .replace(/["'“”‘’「」『』]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectLanguageForText(text: string): string {
  if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(text)) return 'ko-KR';
  if (/[ぁ-んァ-ン]/.test(text)) return 'ja-JP';
  if (/[A-Za-z]/.test(text)) return 'en-US';
  return 'ko-KR';
}

function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function hashStringFast(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(36)}_${(h1 >>> 0).toString(36)}_${input.length}`;
}

/**
 * Deterministically partitions each chapter into large ~1,600-char chunks so that
 * any pause, seek, reload, or revisit inside a chapter reuses the exact same
 * IndexedDB cached audio clip (0 extra API requests).
 */
function findDeterministicChunkForIndex(
  sentences: SentenceItem[],
  targetIndex: number,
): AiSpeechChunk | null {
  if (sentences.length === 0) return null;
  const bounded = Math.max(0, Math.min(targetIndex, sentences.length - 1));
  const chapterIndex = sentences[bounded].chapterIndex;

  // Find chapter span
  let chapterStart = bounded;
  while (chapterStart > 0 && sentences[chapterStart - 1].chapterIndex === chapterIndex) {
    chapterStart -= 1;
  }
  let chapterEnd = bounded;
  while (
    chapterEnd < sentences.length - 1 &&
    sentences[chapterEnd + 1].chapterIndex === chapterIndex
  ) {
    chapterEnd += 1;
  }

  // Partition this chapter deterministically from chapterStart
  let cursor = chapterStart;
  while (cursor <= chapterEnd) {
    const startIdx = cursor;
    let endIdx = cursor;
    let charCount = 0;
    let count = 0;

    while (endIdx <= chapterEnd && count < AI_CHUNK_MAX_SENTENCES) {
      const s = sentences[endIdx];
      const len = cleanTextForSpeech(s.text).length + 2;
      if (count > 0 && charCount + len > AI_CHUNK_MAX_CHARS) {
        break;
      }
      charCount += len;
      count += 1;
      endIdx += 1;
    }

    const actualEnd = Math.max(startIdx, endIdx - 1);

    if (bounded >= startIdx && bounded <= actualEnd) {
      // Build combined text with clean paragraph newlines for natural breathing
      const parts: string[] = [];
      const weights: number[] = [];

      for (let i = startIdx; i <= actualEnd; i++) {
        const cur = sentences[i];
        const next = i < actualEnd ? sentences[i + 1] : null;
        const cleaned = cleanTextForSpeech(cur.text) || cur.text.trim();
        parts.push(cleaned);

        // Separator between sentences
        if (next) {
          if (cur.isHeading || cur.paragraphIndex !== next.paragraphIndex) {
            parts.push('\n\n');
          } else {
            parts.push(' ');
          }
        }

        // Proportional speaking duration weight for sentence highlighting
        const commaCount = (cleaned.match(/[,،、]/g) ?? []).length;
        const hasEndPunct = /[.!?。！？…]$/.test(cleaned);
        const isParaBreak =
          next !== null &&
          (cur.isHeading || cur.paragraphIndex !== next.paragraphIndex);
        const weight =
          Math.max(4, cleaned.length) +
          commaCount * 1.4 +
          (hasEndPunct ? 2.8 : 1.0) +
          (cur.isHeading ? 5.5 : 0) +
          (isParaBreak ? 5.0 : 0);
        weights.push(weight);
      }

      const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
      let accWeight = 0;
      const segments: ChunkTimelineSegment[] = [];
      for (let i = startIdx; i <= actualEnd; i++) {
        const w = weights[i - startIdx];
        const startFrac = accWeight / totalWeight;
        accWeight += w;
        const endFrac = accWeight / totalWeight;
        segments.push({
          sentenceIndex: i,
          startFrac,
          endFrac,
        });
      }

      return {
        startIndex: startIdx,
        endIndex: actualEnd,
        chapterIndex,
        combinedText: parts.join('').trim(),
        segments,
      };
    }

    cursor = actualEnd + 1;
  }

  return null;
}

function loadSavedTone(): NarrationToneId {
  try {
    const raw = localStorage.getItem(TONE_STORAGE_KEY);
    if (raw === 'warm_gentle' || raw === 'calm_audiobook' || raw === 'poetic_soft') {
      return raw;
    }
  } catch {
    // Ignore
  }
  return 'warm_gentle';
}

interface UseSpeechReaderOptions {
  sentences: SentenceItem[];
  initialSentenceIndex: number;
  voiceURI: string;
  rate: number;
  pitch: number;
  volume: number;
  onSentenceChange?: (sentenceIndex: number) => void;
  onSleepTimerEnd?: (reason: 'time' | 'chapter') => void;
  onFinishBook?: () => void;
}

export interface SpeechReaderState {
  isSupported: boolean;
  isAiMode: boolean;
  activeVoiceLabel: string;
  voices: SpeechSynthesisVoice[];
  selectedVoice: SpeechSynthesisVoice | null;
  narrationTone: NarrationToneId;
  setNarrationTone: (tone: NarrationToneId) => void;
  isPlaying: boolean;
  isBuffering: boolean;
  previewingKey: string | null;
  previewGeminiVoice: (voiceId: GeminiVoiceId) => void;
  previewBrowserVoice: (voice: SpeechSynthesisVoice) => void;
  currentIndex: number;
  error: string | null;
  isQuotaError: boolean;
  sleepTimer: SleepTimerOption;
  sleepRemainingSec: number | null;
  playFrom: (index: number) => void;
  togglePlay: () => void;
  pause: () => void;
  stop: () => void;
  nextSentence: () => void;
  prevSentence: () => void;
  setSleepTimer: (option: SleepTimerOption) => void;
}

export function useSpeechReader({
  sentences,
  initialSentenceIndex,
  voiceURI,
  rate,
  pitch,
  volume,
  onSentenceChange,
  onSleepTimerEnd,
  onFinishBook,
}: UseSpeechReaderOptions): SpeechReaderState {
  const hasWebSpeech =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    'SpeechSynthesisUtterance' in window;

  // 배포판(서버 없음)에서는 AI 목소리를 쓸 수 없으므로 브라우저 목소리로 낭독
  const geminiVoiceId = IS_STATIC_DEPLOY ? null : parseGeminiVoiceId(voiceURI);
  const isAiMode = geminiVoiceId !== null;
  const isSupported = isAiMode || hasWebSpeech;

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [narrationTone, setNarrationToneState] = useState<NarrationToneId>(() =>
    loadSavedTone(),
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [previewingKey, setPreviewingKey] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(initialSentenceIndex);
  const [error, setError] = useState<string | null>(null);
  const [isQuotaError, setIsQuotaError] = useState(false);
  const [sleepTimer, setSleepTimerState] = useState<SleepTimerOption>({ type: 'off' });
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  const tokenRef = useRef(0);
  const isPlayingRef = useRef(false);
  const currentIndexRef = useRef(initialSentenceIndex);
  const sentencesRef = useRef(sentences);
  const rateRef = useRef(rate);
  const pitchRef = useRef(pitch);
  const volumeRef = useRef(volume);
  const voiceURIRef = useRef(voiceURI);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const narrationToneRef = useRef(narrationTone);
  const sleepTimerRef = useRef<SleepTimerOption>({ type: 'off' });
  const onSentenceChangeRef = useRef(onSentenceChange);
  const onSleepTimerEndRef = useRef(onSleepTimerEnd);
  const onFinishBookRef = useRef(onFinishBook);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const activeChunkRef = useRef<ActiveLoadedChunk | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const breathTimerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const inFlightCacheRef = useRef<Map<string, Promise<string>>>(new Map());

  sentencesRef.current = sentences;
  rateRef.current = rate;
  pitchRef.current = pitch;
  volumeRef.current = volume;
  voiceURIRef.current = voiceURI;
  voicesRef.current = voices;
  narrationToneRef.current = narrationTone;
  sleepTimerRef.current = sleepTimer;
  onSentenceChangeRef.current = onSentenceChange;
  onSleepTimerEndRef.current = onSleepTimerEnd;
  onFinishBookRef.current = onFinishBook;

  const setNarrationTone = useCallback((tone: NarrationToneId) => {
    setNarrationToneState(tone);
    try {
      localStorage.setItem(TONE_STORAGE_KEY, tone);
    } catch {
      // Ignore
    }
  }, []);

  // Sync initialSentenceIndex when a different book opens
  useEffect(() => {
    const safeIdx =
      sentences.length > 0
        ? Math.max(0, Math.min(initialSentenceIndex, sentences.length - 1))
        : 0;
    currentIndexRef.current = safeIdx;
    setCurrentIndex(safeIdx);
    activeChunkRef.current = null;
  }, [initialSentenceIndex, sentences]);

  // Discover available browser TTS voices
  useEffect(() => {
    if (!hasWebSpeech) return;
    const synth = window.speechSynthesis;

    const loadVoices = () => {
      const list = synth.getVoices();
      if (list.length > 0) {
        setVoices(sortBrowserVoices(list));
      }
    };

    loadVoices();
    synth.addEventListener('voiceschanged', loadVoices);
    const t1 = window.setTimeout(loadVoices, 250);
    const t2 = window.setTimeout(loadVoices, 900);

    return () => {
      synth.removeEventListener('voiceschanged', loadVoices);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [hasWebSpeech]);

  const resolveBrowserVoice = useCallback((): SpeechSynthesisVoice | null => {
    const available = voicesRef.current;
    if (available.length === 0) return null;
    if (voiceURIRef.current && !voiceURIRef.current.startsWith('gemini:')) {
      const exact = available.find((v) => v.voiceURI === voiceURIRef.current);
      if (exact) return exact;
    }
    return available.find((v) => isKoreanVoice(v)) ?? available[0];
  }, []);

  const selectedVoice = !isAiMode
    ? voices.find((v) => v.voiceURI === voiceURI) ??
      voices.find((v) => isKoreanVoice(v)) ??
      voices[0] ??
      null
    : null;

  const activeVoiceLabel = isAiMode
    ? GEMINI_VOICE_OPTIONS.find((v) => v.id === geminiVoiceId)?.name.split(' ')[0] ??
      '코레'
    : selectedVoice
      ? selectedVoice.name
          .replace(/Microsoft |Google |Apple |Online \(Natural\) - Korean \(South Korea\)/g, '')
          .replace(/\s*\(South Korea\)|\s*Korean/gi, '')
          .trim() || selectedVoice.name
      : '무료 음성';

  const getStylePrompt = useCallback(() => {
    const toneObj =
      NARRATION_TONE_OPTIONS.find((t) => t.id === narrationToneRef.current) ??
      NARRATION_TONE_OPTIONS[0];
    return toneObj.stylePrompt;
  }, []);

  const cacheUrlInMemory = useCallback((cacheKey: string, url: string) => {
    if (audioCacheRef.current.size >= MAX_MEM_CACHE_ENTRIES) {
      const oldestKey = audioCacheRef.current.keys().next().value;
      if (oldestKey && oldestKey !== activeChunkRef.current?.cacheKey) {
        const oldestUrl = audioCacheRef.current.get(oldestKey);
        if (oldestUrl) URL.revokeObjectURL(oldestUrl);
        audioCacheRef.current.delete(oldestKey);
      }
    }
    audioCacheRef.current.set(cacheKey, url);
  }, []);

  const buildChunkCacheKey = useCallback(
    (text: string, voiceId: GeminiVoiceId, language: string) => {
      return `tts_v2|${voiceId}|${language}|${narrationToneRef.current}|${hashStringFast(text)}`;
    },
    [],
  );

  /**
   * 3-Tier Cache Lookup:
   * 1) In-memory ObjectURL cache (0ms, 0 quota)
   * 2) Persistent IndexedDB Blob cache across reloads/days (instant, 0 quota)
   * 3) Server `/api/tts/single` (server cache + automatic lite/flash free-tier fallback)
   */
  const fetchChunkAudioUrl = useCallback(
    async (
      text: string,
      voiceId: GeminiVoiceId,
      signal?: AbortSignal,
    ): Promise<{ url: string; cacheKey: string }> => {
      const language = detectLanguageForText(text);
      const style = getStylePrompt();
      const cacheKey = buildChunkCacheKey(text, voiceId, language);

      // Tier 1: In-memory cache
      const memHit = audioCacheRef.current.get(cacheKey);
      if (memHit) {
        audioCacheRef.current.delete(cacheKey);
        audioCacheRef.current.set(cacheKey, memHit);
        return { url: memHit, cacheKey };
      }

      // Deduplicate concurrent requests
      const existingPromise = inFlightCacheRef.current.get(cacheKey);
      if (existingPromise) {
        const url = await existingPromise;
        return { url, cacheKey };
      }

      const promise = (async () => {
        // Tier 2: Persistent IndexedDB cache
        const diskBlob = await getCachedTtsAudioBlob(cacheKey);
        if (diskBlob) {
          const url = URL.createObjectURL(diskBlob);
          cacheUrlInMemory(cacheKey, url);
          return url;
        }

        // Tier 3: Server synthesis (with dual-model fallback)
        const res = await fetch('/api/tts/single', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voice: voiceId,
            language,
            style,
          }),
          signal,
        });

        const data = (await res.json().catch(() => ({}))) as {
          audioBase64?: string;
          mimeType?: string;
          error?: string;
        };

        if (!res.ok || !data.audioBase64) {
          const err = new Error(
            data.error ||
              'AI 음성 생성에 실패했습니다. 무료 브라우저 음성으로 전환해 계속 들을 수 있습니다.',
          ) as Error & { status?: number };
          err.status = res.status;
          throw err;
        }

        const blob = base64ToBlob(data.audioBase64, data.mimeType || 'audio/wav');
        // Save persistently so replaying later uses 0 API quota
        void saveCachedTtsAudioBlob(cacheKey, blob);

        const url = URL.createObjectURL(blob);
        cacheUrlInMemory(cacheKey, url);
        return url;
      })();

      inFlightCacheRef.current.set(cacheKey, promise);
      try {
        const url = await promise;
        return { url, cacheKey };
      } finally {
        inFlightCacheRef.current.delete(cacheKey);
      }
    },
    [buildChunkCacheKey, cacheUrlInMemory, getStylePrompt],
  );

  const stopSyncLoop = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearInterval(syncTimerRef.current);
      syncTimerRef.current = null;
    }
  }, []);

  const syncHighlightedSentenceFromAudio = useCallback(() => {
    const audio = audioElRef.current;
    const loaded = activeChunkRef.current;
    if (!audio || !loaded || !isPlayingRef.current) return;
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;

    const ratio = Math.max(0, Math.min(0.9999, audio.currentTime / audio.duration));
    const segments = loaded.chunk.segments;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (ratio >= seg.startFrac && (ratio < seg.endFrac || i === segments.length - 1)) {
        if (currentIndexRef.current !== seg.sentenceIndex) {
          currentIndexRef.current = seg.sentenceIndex;
          setCurrentIndex(seg.sentenceIndex);
          onSentenceChangeRef.current?.(seg.sentenceIndex);
        }
        break;
      }
    }
  }, []);

  const startSyncLoop = useCallback(() => {
    stopSyncLoop();
    syncTimerRef.current = window.setInterval(syncHighlightedSentenceFromAudio, 140);
  }, [stopSyncLoop, syncHighlightedSentenceFromAudio]);

  const cancelAllPlayback = useCallback(
    (preserveLoadedAiChunk = false) => {
      tokenRef.current += 1;
      stopSyncLoop();

      if (breathTimerRef.current) {
        window.clearTimeout(breathTimerRef.current);
        breathTimerRef.current = null;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }

      if (audioElRef.current) {
        audioElRef.current.pause();
        if (!preserveLoadedAiChunk) {
          audioElRef.current.onended = null;
          audioElRef.current.onerror = null;
          audioElRef.current.ontimeupdate = null;
          audioElRef.current.currentTime = 0;
          activeChunkRef.current = null;
        }
      }

      if (hasWebSpeech) {
        window.speechSynthesis.cancel();
      }
      setIsBuffering(false);
    },
    [hasWebSpeech, stopSyncLoop],
  );

  const pause = useCallback(() => {
    // Keep loaded AI chunk in place so resume continues from exact millisecond with 0 API calls
    cancelAllPlayback(true);
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, [cancelAllPlayback]);

  const stop = useCallback(() => {
    cancelAllPlayback(false);
    isPlayingRef.current = false;
    setIsPlaying(false);
    setSleepTimerState({ type: 'off' });
    setSleepRemainingSec(null);
  }, [cancelAllPlayback]);

  const advanceAfterSentence = useCallback(
    (
      completedIndex: number,
      speakFn: (idx: number) => void,
      addNaturalPause: boolean,
    ) => {
      const list = sentencesRef.current;
      const completedItem = list[completedIndex];
      const nextIdx = completedIndex + 1;

      if (nextIdx >= list.length) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        setIsBuffering(false);
        activeChunkRef.current = null;
        onFinishBookRef.current?.();
        return;
      }

      const nextItem = list[nextIdx];
      if (
        sleepTimerRef.current.type === 'end_of_chapter' &&
        completedItem &&
        nextItem &&
        nextItem.chapterIndex !== completedItem.chapterIndex
      ) {
        currentIndexRef.current = nextIdx;
        setCurrentIndex(nextIdx);
        onSentenceChangeRef.current?.(nextIdx);
        isPlayingRef.current = false;
        setIsPlaying(false);
        setIsBuffering(false);
        activeChunkRef.current = null;
        setSleepTimerState({ type: 'off' });
        setSleepRemainingSec(null);
        onSleepTimerEndRef.current?.('chapter');
        return;
      }

      if (addNaturalPause) {
        const isParaBreak =
          completedItem &&
          nextItem &&
          (completedItem.isHeading ||
            completedItem.paragraphIndex !== nextItem.paragraphIndex);
        const baseDelay = isParaBreak ? 520 : 280;
        const scaledDelay = Math.round(baseDelay / Math.max(0.7, rateRef.current));
        const myToken = tokenRef.current;
        breathTimerRef.current = window.setTimeout(() => {
          if (tokenRef.current !== myToken || !isPlayingRef.current) return;
          speakFn(nextIdx);
        }, scaledDelay);
      } else {
        speakFn(nextIdx);
      }
    },
    [],
  );

  const speakIndex = useCallback(
    (index: number, options?: { resumeExactTimeIfSameChunk?: boolean }) => {
      const list = sentencesRef.current;
      if (list.length === 0) return;

      const boundedIndex = Math.max(0, Math.min(index, list.length - 1));
      const item = list[boundedIndex];
      if (!item) return;

      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        setPreviewingKey(null);
      }

      const activeGeminiVoice = parseGeminiVoiceId(voiceURIRef.current);

      // --- Path A: Batched AI Studio Voice (Kore / Zephyr / etc.) ---
      if (activeGeminiVoice) {
        const chunk = findDeterministicChunkForIndex(list, boundedIndex);
        if (!chunk || !chunk.combinedText) {
          advanceAfterSentence(boundedIndex, speakIndex, false);
          return;
        }

        const language = detectLanguageForText(chunk.combinedText);
        const expectedCacheKey = buildChunkCacheKey(
          chunk.combinedText,
          activeGeminiVoice,
          language,
        );

        // Fast Path: Already loaded this exact chunk! Just seek & resume (0 network calls, 0ms latency)
        const existingLoaded = activeChunkRef.current;
        const existingAudio = audioElRef.current;
        if (
          existingLoaded &&
          existingAudio &&
          existingLoaded.cacheKey === expectedCacheKey &&
          existingAudio.src === existingLoaded.audioUrl
        ) {
          tokenRef.current += 1;
          const myToken = tokenRef.current;
          setError(null);
          setIsQuotaError(false);
          setIsBuffering(false);
          currentIndexRef.current = boundedIndex;
          setCurrentIndex(boundedIndex);
          isPlayingRef.current = true;
          setIsPlaying(true);
          onSentenceChangeRef.current?.(boundedIndex);

          const shouldKeepTime = Boolean(options?.resumeExactTimeIfSameChunk);
          if (!shouldKeepTime && Number.isFinite(existingAudio.duration) && existingAudio.duration > 0) {
            const seg = existingLoaded.chunk.segments.find(
              (s) => s.sentenceIndex === boundedIndex,
            );
            if (seg) {
              existingAudio.currentTime = Math.max(
                0,
                Math.min(existingAudio.duration - 0.1, seg.startFrac * existingAudio.duration),
              );
            }
          }

          existingAudio.playbackRate = Math.max(0.5, Math.min(2.5, rateRef.current));
          existingAudio.volume = Math.max(0, Math.min(1, volumeRef.current));
          existingAudio.ontimeupdate = syncHighlightedSentenceFromAudio;
          existingAudio.onended = () => {
            if (tokenRef.current !== myToken || !isPlayingRef.current) return;
            stopSyncLoop();
            activeChunkRef.current = null;
            advanceAfterSentence(existingLoaded.chunk.endIndex, speakIndex, false);
          };

          startSyncLoop();
          void existingAudio.play().catch((playErr: unknown) => {
            if (tokenRef.current !== myToken) return;
            if (playErr instanceof Error && playErr.name === 'AbortError') return;
            stopSyncLoop();
            isPlayingRef.current = false;
            setIsPlaying(false);
            setError('브라우저에서 오디오 재생이 차단되었습니다. 재생 버튼을 다시 눌러 주세요.');
          });
          return;
        }

        // Otherwise load chunk (Memory -> IndexedDB -> Server)
        cancelAllPlayback(false);
        const myToken = tokenRef.current;

        setError(null);
        setIsQuotaError(false);
        currentIndexRef.current = boundedIndex;
        setCurrentIndex(boundedIndex);
        isPlayingRef.current = true;
        setIsPlaying(true);
        onSentenceChangeRef.current?.(boundedIndex);

        const controller = new AbortController();
        abortControllerRef.current = controller;

        if (!audioCacheRef.current.has(expectedCacheKey)) {
          setIsBuffering(true);
        }

        void fetchChunkAudioUrl(chunk.combinedText, activeGeminiVoice, controller.signal)
          .then(({ url, cacheKey }) => {
            if (tokenRef.current !== myToken || !isPlayingRef.current) return;
            setIsBuffering(false);

            if (!audioElRef.current) {
              audioElRef.current = new Audio();
            }
            const audio = audioElRef.current;
            audio.src = url;
            audio.playbackRate = Math.max(0.5, Math.min(2.5, rateRef.current));
            audio.volume = Math.max(0, Math.min(1, volumeRef.current));
            if ('preservesPitch' in audio) {
              (audio as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch =
                true;
            }

            activeChunkRef.current = {
              cacheKey,
              chunk,
              audioUrl: url,
            };

            const targetSeg = chunk.segments.find((s) => s.sentenceIndex === boundedIndex);
            const seekToTargetSentence = () => {
              if (
                targetSeg &&
                targetSeg.startFrac > 0.005 &&
                Number.isFinite(audio.duration) &&
                audio.duration > 0
              ) {
                audio.currentTime = Math.max(
                  0,
                  Math.min(audio.duration - 0.1, targetSeg.startFrac * audio.duration),
                );
              }
            };

            audio.onloadedmetadata = () => {
              if (tokenRef.current !== myToken) return;
              seekToTargetSentence();
            };

            audio.ontimeupdate = syncHighlightedSentenceFromAudio;

            audio.onended = () => {
              if (tokenRef.current !== myToken || !isPlayingRef.current) return;
              stopSyncLoop();
              activeChunkRef.current = null;
              advanceAfterSentence(chunk.endIndex, speakIndex, false);
            };

            audio.onerror = () => {
              if (tokenRef.current !== myToken) return;
              stopSyncLoop();
              isPlayingRef.current = false;
              setIsPlaying(false);
              setIsBuffering(false);
              activeChunkRef.current = null;
              setError('오디오 재생 중 오류가 발생했습니다. 다시 재생을 눌러 주세요.');
            };

            startSyncLoop();
            void audio
              .play()
              .then(() => {
                if (tokenRef.current !== myToken) return;
                if (audio.readyState >= 1) {
                  seekToTargetSentence();
                }
              })
              .catch((playErr: unknown) => {
                if (tokenRef.current !== myToken) return;
                if (playErr instanceof Error && playErr.name === 'AbortError') return;
                stopSyncLoop();
                isPlayingRef.current = false;
                setIsPlaying(false);
                setIsBuffering(false);
                setError('브라우저에서 오디오 재생이 차단되었습니다. 재생 버튼을 다시 눌러 주세요.');
              });
          })
          .catch((err: unknown) => {
            if (tokenRef.current !== myToken) return;
            if (err instanceof Error && err.name === 'AbortError') return;
            stopSyncLoop();
            isPlayingRef.current = false;
            setIsPlaying(false);
            setIsBuffering(false);
            const status = (err as { status?: number })?.status;
            const msg =
              err instanceof Error
                ? err.message
                : 'AI 음성 생성 중 오류가 발생했습니다.';
            const hitQuota =
              status === 429 ||
              msg.includes('Quota') ||
              msg.includes('한도') ||
              msg.includes('RESOURCE_EXHAUSTED');
            setIsQuotaError(hitQuota);
            setError(msg);
          });
        return;
      }

      // --- Path B: Free Unlimited Optimized Browser Voice ---
      cancelAllPlayback(false);
      const myToken = tokenRef.current;

      setError(null);
      setIsQuotaError(false);
      currentIndexRef.current = boundedIndex;
      setCurrentIndex(boundedIndex);
      isPlayingRef.current = true;
      setIsPlaying(true);
      onSentenceChangeRef.current?.(boundedIndex);

      if (!hasWebSpeech) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        setError('현재 브라우저에서 무료 음성 읽기를 지원하지 않습니다.');
        return;
      }

      const spokenText = cleanTextForBrowserSpeech(item.text);
      if (!spokenText) {
        advanceAfterSentence(boundedIndex, speakIndex, false);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(spokenText);
      const chosenVoice = resolveBrowserVoice();
      if (chosenVoice) {
        utterance.voice = chosenVoice;
        utterance.lang = chosenVoice.lang;
      } else {
        utterance.lang = detectLanguageForText(spokenText);
      }
      utterance.rate = Math.max(0.5, Math.min(2.5, rateRef.current));
      utterance.pitch = Math.max(0.5, Math.min(1.5, pitchRef.current));
      utterance.volume = Math.max(0, Math.min(1, volumeRef.current));

      utterance.onend = () => {
        if (tokenRef.current !== myToken || !isPlayingRef.current) return;
        advanceAfterSentence(boundedIndex, speakIndex, true);
      };

      utterance.onerror = (ev) => {
        if (tokenRef.current !== myToken) return;
        if (ev.error === 'canceled' || ev.error === 'interrupted') {
          return;
        }
        isPlayingRef.current = false;
        setIsPlaying(false);
        setError('음성 재생 중 일시적인 오류가 발생했습니다. 다시 재생을 눌러 주세요.');
      };

      window.speechSynthesis.speak(utterance);
    },
    [
      advanceAfterSentence,
      buildChunkCacheKey,
      cancelAllPlayback,
      fetchChunkAudioUrl,
      hasWebSpeech,
      resolveBrowserVoice,
      startSyncLoop,
      stopSyncLoop,
      syncHighlightedSentenceFromAudio,
    ],
  );

  // Live preview for Free Browser Voices
  const previewBrowserVoice = useCallback(
    (voice: SpeechSynthesisVoice) => {
      if (!hasWebSpeech) return;
      if (isPlayingRef.current) pause();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      window.speechSynthesis.cancel();
      setError(null);
      setIsQuotaError(false);

      const sampleText = isKoreanVoice(voice)
        ? '안녕하세요, 오늘 밤에도 별이 바람에 스치웁니다. 차분하고 편안한 목소리로 책을 읽어드릴게요.'
        : 'Hello, let me read your book aloud in a calm and gentle voice.';

      const utterance = new SpeechSynthesisUtterance(sampleText);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = Math.max(0.5, Math.min(2.5, rateRef.current));
      utterance.pitch = Math.max(0.5, Math.min(1.5, pitchRef.current));
      utterance.volume = Math.max(0, Math.min(1, volumeRef.current));

      setPreviewingKey(voice.voiceURI);
      utterance.onend = () => setPreviewingKey(null);
      utterance.onerror = () => setPreviewingKey(null);
      window.speechSynthesis.speak(utterance);
    },
    [hasWebSpeech, pause],
  );

  // Live preview for AI Studio Voices (also persistently cached in IndexedDB)
  const previewGeminiVoice = useCallback(
    async (voiceId: GeminiVoiceId) => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      if (isPlayingRef.current) {
        pause();
      }
      if (hasWebSpeech) {
        window.speechSynthesis.cancel();
      }
      setError(null);
      setIsQuotaError(false);
      setPreviewingKey(`gemini:${voiceId}`);

      try {
        const cacheKey = `preview_v2|${voiceId}|ko-KR`;
        let url = audioCacheRef.current.get(cacheKey);
        if (!url) {
          const diskBlob = await getCachedTtsAudioBlob(cacheKey);
          if (diskBlob) {
            url = URL.createObjectURL(diskBlob);
            cacheUrlInMemory(cacheKey, url);
          }
        }
        if (!url) {
          const res = await fetch('/api/tts/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ voice: voiceId, language: 'ko-KR' }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            audioBase64?: string;
            mimeType?: string;
            error?: string;
          };
          if (!res.ok || !data.audioBase64) {
            const err = new Error(
              data.error || '미리듣기 음성을 불러오지 못했습니다.',
            ) as Error & { status?: number };
            err.status = res.status;
            throw err;
          }
          const blob = base64ToBlob(data.audioBase64, data.mimeType || 'audio/wav');
          void saveCachedTtsAudioBlob(cacheKey, blob);
          url = URL.createObjectURL(blob);
          cacheUrlInMemory(cacheKey, url);
        }

        const audio = new Audio(url);
        audio.volume = Math.max(0, Math.min(1, volumeRef.current));
        previewAudioRef.current = audio;
        audio.onended = () => setPreviewingKey(null);
        audio.onerror = () => setPreviewingKey(null);
        await audio.play();
      } catch (err) {
        setPreviewingKey(null);
        const status = (err as { status?: number })?.status;
        const msg =
          err instanceof Error ? err.message : '미리듣기 재생 중 오류가 발생했습니다.';
        setIsQuotaError(
          status === 429 ||
            msg.includes('Quota') ||
            msg.includes('한도') ||
            msg.includes('RESOURCE_EXHAUSTED'),
        );
        setError(msg);
      }
    },
    [cacheUrlInMemory, hasWebSpeech, pause],
  );

  const playFrom = useCallback(
    (index: number) => {
      speakIndex(index, { resumeExactTimeIfSameChunk: false });
    },
    [speakIndex],
  );

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      pause();
    } else {
      speakIndex(currentIndexRef.current, { resumeExactTimeIfSameChunk: true });
    }
  }, [pause, speakIndex]);

  const nextSentence = useCallback(() => {
    const nextIdx = Math.min(sentencesRef.current.length - 1, currentIndexRef.current + 1);
    if (isPlayingRef.current) {
      speakIndex(nextIdx, { resumeExactTimeIfSameChunk: false });
    } else {
      currentIndexRef.current = nextIdx;
      setCurrentIndex(nextIdx);
      onSentenceChangeRef.current?.(nextIdx);
    }
  }, [speakIndex]);

  const prevSentence = useCallback(() => {
    const prevIdx = Math.max(0, currentIndexRef.current - 1);
    if (isPlayingRef.current) {
      speakIndex(prevIdx, { resumeExactTimeIfSameChunk: false });
    } else {
      currentIndexRef.current = prevIdx;
      setCurrentIndex(prevIdx);
      onSentenceChangeRef.current?.(prevIdx);
    }
  }, [speakIndex]);

  // Apply playbackRate & volume live for AI audio without restarting the chunk
  useEffect(() => {
    if (isAiMode && audioElRef.current) {
      audioElRef.current.playbackRate = Math.max(0.5, Math.min(2.5, rate));
      audioElRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [isAiMode, rate, volume]);

  // Clear quota errors immediately when switching to free browser voice
  useEffect(() => {
    if (!isAiMode) {
      setIsQuotaError(false);
      setError(null);
    }
  }, [isAiMode]);

  // Re-speak when voice, tone, or browser rate/pitch/volume changes mid-playback
  const prevSettingsKeyRef = useRef(
    `${voiceURI}|${narrationTone}|${isAiMode ? 'ai' : `${rate}|${pitch}|${volume}`}`,
  );
  useEffect(() => {
    const nextKey = `${voiceURI}|${narrationTone}|${isAiMode ? 'ai' : `${rate}|${pitch}|${volume}`}`;
    if (prevSettingsKeyRef.current !== nextKey) {
      prevSettingsKeyRef.current = nextKey;
      if (isPlayingRef.current) {
        const timer = window.setTimeout(() => {
          if (isPlayingRef.current) {
            speakIndex(currentIndexRef.current, { resumeExactTimeIfSameChunk: false });
          }
        }, 160);
        return () => window.clearTimeout(timer);
      }
    }
  }, [voiceURI, narrationTone, isAiMode, rate, pitch, volume, speakIndex]);

  // Chrome Web Speech API keep-alive watchdog (browser voice mode only)
  useEffect(() => {
    if (isAiMode || !hasWebSpeech || !isPlaying) return;
    const interval = window.setInterval(() => {
      if (isPlayingRef.current && window.speechSynthesis.speaking) {
        window.speechSynthesis.pause();
        window.speechSynthesis.resume();
      }
    }, 10_000);
    return () => window.clearInterval(interval);
  }, [isAiMode, hasWebSpeech, isPlaying]);

  // Sleep timer management
  const setSleepTimer = useCallback((option: SleepTimerOption) => {
    setSleepTimerState(option);
    if (option.type === 'minutes') {
      setSleepRemainingSec(option.minutes * 60);
    } else {
      setSleepRemainingSec(null);
    }
  }, []);

  useEffect(() => {
    if (sleepTimer.type !== 'minutes') return;
    const timer = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          cancelAllPlayback(true);
          isPlayingRef.current = false;
          setIsPlaying(false);
          setSleepTimerState({ type: 'off' });
          onSleepTimerEndRef.current?.('time');
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sleepTimer, cancelAllPlayback]);

  // Cleanup audio & cached Blob URLs on unmount
  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      stopSyncLoop();
      if (breathTimerRef.current) {
        window.clearTimeout(breathTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      if (hasWebSpeech) {
        window.speechSynthesis.cancel();
      }
      for (const url of audioCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      audioCacheRef.current.clear();
    };
  }, [hasWebSpeech, stopSyncLoop]);

  return {
    isSupported,
    isAiMode,
    activeVoiceLabel,
    voices,
    selectedVoice,
    narrationTone,
    setNarrationTone,
    isPlaying,
    isBuffering,
    previewingKey,
    previewGeminiVoice,
    previewBrowserVoice,
    currentIndex,
    error,
    isQuotaError,
    sleepTimer,
    sleepRemainingSec,
    playFrom,
    togglePlay,
    pause,
    stop,
    nextSentence,
    prevSentence,
    setSleepTimer,
  };
}
