import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Gauge,
  Loader2,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { SleepTimerOption } from '../types/ebook';
import type { AmbientAudioState } from '../hooks/useAmbientAudio';
import {
  GEMINI_VOICE_OPTIONS,
  getBrowserVoiceQualityLabel,
  isKoreanVoice,
  NARRATION_TONE_OPTIONS,
  parseGeminiVoiceId,
  type GeminiVoiceId,
  type NarrationToneId,
} from '../hooks/useSpeechReader';
import { AmbientAudioPanel } from './AmbientAudioPanel';
import { IS_STATIC_DEPLOY } from '../lib/deployMode';

interface AudioControlBarProps {
  isSupported: boolean;
  isAiMode: boolean;
  isPlaying: boolean;
  isBuffering: boolean;
  currentIndex: number;
  totalSentences: number;
  currentChapterTitle: string;
  hasPrevChapter: boolean;
  hasNextChapter: boolean;
  voiceURI: string;
  activeVoiceLabel: string;
  voices: SpeechSynthesisVoice[];
  selectedVoice: SpeechSynthesisVoice | null;
  narrationTone: NarrationToneId;
  previewingKey: string | null;
  rate: number;
  pitch: number;
  volume: number;
  sleepTimer: SleepTimerOption;
  sleepRemainingSec: number | null;
  error: string | null;
  isQuotaError: boolean;
  ambient: AmbientAudioState;
  onTogglePlay: () => void;
  onPrevSentence: () => void;
  onNextSentence: () => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onSeekSentence: (sentenceIndex: number) => void;
  onChangeRate: (rate: number) => void;
  onChangePitch: (pitch: number) => void;
  onChangeVolume: (volume: number) => void;
  onChangeVoice: (voiceURI: string) => void;
  onChangeNarrationTone: (tone: NarrationToneId) => void;
  onPreviewGeminiVoice: (voiceId: GeminiVoiceId) => void;
  onPreviewBrowserVoice: (voice: SpeechSynthesisVoice) => void;
  onApplyGentleFreePreset: () => void;
  onSwitchToFreeVoice: () => void;
  onChangeSleepTimer: (opt: SleepTimerOption) => void;
}

type ActivePanel = 'none' | 'speed' | 'voice' | 'sleep' | 'ambient';

const SPEED_PRESETS = [0.7, 0.8, 1.0, 1.2, 1.5, 1.8, 2.0, 2.5];
const SLEEP_MINUTES = [5, 15, 30, 45, 60];

function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const AudioControlBar: React.FC<AudioControlBarProps> = ({
  isSupported,
  isAiMode,
  isPlaying,
  isBuffering,
  currentIndex,
  totalSentences,
  currentChapterTitle,
  hasPrevChapter,
  hasNextChapter,
  voiceURI,
  activeVoiceLabel,
  voices,
  selectedVoice,
  narrationTone,
  previewingKey,
  rate,
  pitch,
  volume,
  sleepTimer,
  sleepRemainingSec,
  error,
  isQuotaError,
  ambient,
  onTogglePlay,
  onPrevSentence,
  onNextSentence,
  onPrevChapter,
  onNextChapter,
  onSeekSentence,
  onChangeRate,
  onChangePitch,
  onChangeVolume,
  onChangeVoice,
  onChangeNarrationTone,
  onPreviewGeminiVoice,
  onPreviewBrowserVoice,
  onApplyGentleFreePreset,
  onSwitchToFreeVoice,
  onChangeSleepTimer,
}) => {
  const [openPanel, setOpenPanel] = useState<ActivePanel>('none');
  const [voiceTab, setVoiceTab] = useState<'free' | 'ai'>(() =>
    isAiMode ? 'ai' : 'free',
  );
  const [lastNonZeroVolume, setLastNonZeroVolume] = useState(1.0);

  const activeGeminiVoiceId = parseGeminiVoiceId(voiceURI);

  const handleToggleMute = () => {
    if (volume > 0.01) {
      setLastNonZeroVolume(volume);
      onChangeVolume(0);
    } else {
      onChangeVolume(lastNonZeroVolume > 0.05 ? lastNonZeroVolume : 0.85);
    }
  };

  const pitchDescription =
    pitch <= 0.85
      ? '낮고 차분함'
      : pitch < 0.98
        ? '부드러운 저음'
        : pitch <= 1.04
          ? '기본'
          : pitch <= 1.2
            ? '밝고 경쾌함'
            : '높은 톤';

  const togglePanel = (panel: ActivePanel) => {
    if (panel === 'voice') {
      setVoiceTab(isAiMode ? 'ai' : 'free');
    }
    setOpenPanel((prev) => (prev === panel ? 'none' : panel));
  };

  const progressPercent =
    totalSentences > 1
      ? Math.round((currentIndex / (totalSentences - 1)) * 100)
      : totalSentences === 1
        ? 100
        : 0;

  const sleepLabel =
    sleepTimer.type === 'minutes' && sleepRemainingSec !== null
      ? formatCountdown(sleepRemainingSec)
      : sleepTimer.type === 'end_of_chapter'
        ? '챕터 끝'
        : '취침';

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-30 border-t backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-elevated) 95%, transparent)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      {/* Interactive Popover Panel above Control Bar */}
      {openPanel === 'ambient' && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 relative">
          <div className="absolute bottom-3 right-4 sm:right-6">
            <AmbientAudioPanel
              ambient={ambient}
              onClose={() => setOpenPanel('none')}
            />
          </div>
        </div>
      )}

      {openPanel !== 'none' && openPanel !== 'ambient' && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 relative">
          <div
            className="absolute bottom-3 right-4 sm:right-6 w-80 max-w-[calc(100vw-2rem)] rounded-xl border p-4 shadow-xl space-y-4"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold">
                {openPanel === 'speed' && '낭독 설정 (배속 · 높낮이 · 볼륨)'}
                {openPanel === 'voice' && '낭독 목소리 선택'}
                {openPanel === 'sleep' && '취침 타이머'}
              </h4>
              <button
                type="button"
                onClick={() => setOpenPanel('none')}
                aria-label="설정 닫기"
                className="p-1 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {openPanel === 'speed' && (
              <div className="space-y-4">
                {/* 1. Playback Rate */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                      재생 배속
                    </span>
                    <span className="font-numeric font-semibold" style={{ color: 'var(--accent)' }}>
                      {rate.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.05}
                    value={rate}
                    onChange={(e) =>
                      onChangeRate(Number(Number(e.target.value).toFixed(2)))
                    }
                    aria-label="재생 배속"
                    className="reader-slider w-full"
                  />
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {SPEED_PRESETS.map((preset) => {
                      const active = Math.abs(rate - preset) < 0.03;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => onChangeRate(preset)}
                          className="py-1.5 rounded-md text-xs font-numeric font-medium border transition-colors cursor-pointer"
                          style={{
                            backgroundColor: active
                              ? 'var(--accent)'
                              : 'var(--bg-surface)',
                            color: active
                              ? 'var(--accent-contrast)'
                              : 'var(--text-primary)',
                            borderColor: active
                              ? 'var(--accent)'
                              : 'var(--border-hairline)',
                          }}
                        >
                          {preset.toFixed(1)}x
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Fine Voice Pitch */}
                <div
                  className="space-y-2 pt-3 border-t"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                      음성 높낮이 (Pitch)
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-numeric text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {pitch.toFixed(2)} · {pitchDescription}
                      </span>
                      {Math.abs(pitch - 1.0) >= 0.01 && (
                        <button
                          type="button"
                          onClick={() => onChangePitch(1.0)}
                          title="높낮이 기본값(1.00)으로 초기화"
                          aria-label="높낮이 초기화"
                          className="p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onChangePitch(
                          Number(Math.max(0.5, pitch - 0.05).toFixed(2)),
                        )
                      }
                      aria-label="음성 높낮이 낮추기"
                      className="w-7 h-7 rounded-md border flex items-center justify-center shrink-0 cursor-pointer"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Minus className="w-3 h-3" />
                    </button>

                    <input
                      type="range"
                      min={0.5}
                      max={1.5}
                      step={0.02}
                      value={pitch}
                      onChange={(e) =>
                        onChangePitch(Number(Number(e.target.value).toFixed(2)))
                      }
                      aria-label="음성 높낮이 세밀 조절"
                      className="reader-slider flex-1"
                    />

                    <button
                      type="button"
                      onClick={() =>
                        onChangePitch(
                          Number(Math.min(1.5, pitch + 0.05).toFixed(2)),
                        )
                      }
                      aria-label="음성 높낮이 높이기"
                      className="w-7 h-7 rounded-md border flex items-center justify-center shrink-0 cursor-pointer"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  {isAiMode && (
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      높낮이 조절은 무료 음성 모드에서 적용됩니다.
                    </p>
                  )}
                </div>

                {/* 3. Fine Narration Volume */}
                <div
                  className="space-y-2 pt-3 border-t"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                      낭독 볼륨
                    </span>
                    <span className="font-numeric text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {Math.round(volume * 100)}%
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      aria-label={volume > 0.01 ? '낭독 음소거' : '낭독 음소거 해제'}
                      title={volume > 0.01 ? '음소거' : '음소거 해제'}
                      className="w-7 h-7 rounded-md border flex items-center justify-center shrink-0 cursor-pointer"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        backgroundColor: 'var(--bg-surface)',
                        color:
                          volume <= 0.01
                            ? 'var(--danger)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      {volume <= 0.01 ? (
                        <VolumeX className="w-3.5 h-3.5" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={volume}
                      onChange={(e) =>
                        onChangeVolume(Number(Number(e.target.value).toFixed(2)))
                      }
                      aria-label="낭독 볼륨 세밀 조절"
                      className="reader-slider flex-1"
                    />
                  </div>
                </div>
              </div>
            )}

            {openPanel === 'voice' && (
              <div className="space-y-3.5">
                {/* Voice Engine Tabs */}
                <div
                  className={`grid ${IS_STATIC_DEPLOY ? 'grid-cols-1' : 'grid-cols-2'} gap-1 p-1 rounded-lg border`}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  {!IS_STATIC_DEPLOY && (
                  <button
                    type="button"
                    onClick={() => setVoiceTab('ai')}
                    className="py-1.5 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                    style={{
                      backgroundColor:
                        voiceTab === 'ai' ? 'var(--bg-elevated)' : 'transparent',
                      color:
                        voiceTab === 'ai'
                          ? 'var(--text-primary)'
                          : 'var(--text-muted)',
                    }}
                  >
                    AI 스튜디오 (코레)
                  </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setVoiceTab('free')}
                    className="py-1.5 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                    style={{
                      backgroundColor:
                        voiceTab === 'free' ? 'var(--bg-elevated)' : 'transparent',
                      color:
                        voiceTab === 'free'
                          ? 'var(--text-primary)'
                          : 'var(--text-muted)',
                    }}
                  >
                    브라우저 무제한 음성
                  </button>
                </div>

                {voiceTab === 'free' ? (
                  <div className="space-y-3">
                    {/* 1-Click Warm Gentle Reading Tuning */}
                    <div
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium">부드러운 낭독 톤</p>
                        <p
                          className="text-[11px] truncate"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          0.95배속 · 차분한 음높이 · 문장 호흡
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onApplyGentleFreePreset}
                        className="px-2.5 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-strong)',
                          color: 'var(--accent)',
                        }}
                      >
                        추천 적용
                      </button>
                    </div>

                    {voices.length === 0 ? (
                      <p className="text-xs py-3" style={{ color: 'var(--text-muted)' }}>
                        기기의 무료 음성을 불러오는 중입니다.
                      </p>
                    ) : (
                      <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                        {voices.map((v) => {
                          const active = !isAiMode && selectedVoice?.voiceURI === v.voiceURI;
                          const quality = getBrowserVoiceQualityLabel(v);
                          const isPreviewing = previewingKey === v.voiceURI;
                          const cleanName = v.name
                            .replace(/Online \(Natural\) - Korean \(South Korea\)/g, 'Natural')
                            .trim();

                          return (
                            <div
                              key={v.voiceURI}
                              className="flex items-center gap-1.5 rounded-lg border p-2 transition-colors"
                              style={{
                                backgroundColor: active
                                  ? 'var(--accent-soft)'
                                  : 'var(--bg-surface)',
                                borderColor: active
                                  ? 'var(--accent)'
                                  : 'var(--border-hairline)',
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => onChangeVoice(v.voiceURI)}
                                className="flex-1 text-left min-w-0 cursor-pointer"
                              >
                                <div
                                  className="text-xs font-semibold truncate"
                                  style={{
                                    color: active
                                      ? 'var(--accent)'
                                      : 'var(--text-primary)',
                                  }}
                                >
                                  {cleanName}
                                </div>
                                <div
                                  className="text-[11px] truncate mt-0.5 flex items-center gap-1.5"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <span className="font-numeric">{v.lang}</span>
                                  {quality && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span style={{ color: 'var(--accent)' }}>
                                        {quality}
                                      </span>
                                    </>
                                  )}
                                  {!quality && isKoreanVoice(v) && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>한국어</span>
                                    </>
                                  )}
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => onPreviewBrowserVoice(v)}
                                disabled={isPreviewing}
                                aria-label={`${cleanName} 미리듣기`}
                                className="px-2 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                                style={{
                                  backgroundColor: 'var(--bg-elevated)',
                                  borderColor: 'var(--border-strong)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {isPreviewing ? '재생 중' : '미리듣기'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <p
                      className="text-[11px] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      AI 무료 일일 한도를 모두 썼을 때 무제한으로 이어 들을 수 있는 기기 기본 음성입니다.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Tone style selector */}
                    <div className="space-y-1.5">
                      <span
                        className="text-[11px] font-medium block"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        낭독 분위기
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {NARRATION_TONE_OPTIONS.map((t) => {
                          const active = narrationTone === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => onChangeNarrationTone(t.id)}
                              className="py-1.5 px-1.5 rounded-md text-[11px] font-medium border whitespace-nowrap truncate transition-colors cursor-pointer"
                              style={{
                                backgroundColor: active
                                  ? 'var(--accent-soft)'
                                  : 'var(--bg-surface)',
                                borderColor: active
                                  ? 'var(--accent)'
                                  : 'var(--border-hairline)',
                                color: active
                                  ? 'var(--accent)'
                                  : 'var(--text-secondary)',
                              }}
                            >
                              {t.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 5 Studio AI Voices */}
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                      {GEMINI_VOICE_OPTIONS.map((v) => {
                        const active = isAiMode && activeGeminiVoiceId === v.id;
                        const isPreviewing = previewingKey === `gemini:${v.id}`;
                        return (
                          <div
                            key={v.id}
                            className="flex items-center gap-1.5 rounded-lg border p-2 transition-colors"
                            style={{
                              backgroundColor: active
                                ? 'var(--accent-soft)'
                                : 'var(--bg-surface)',
                              borderColor: active
                                ? 'var(--accent)'
                                : 'var(--border-hairline)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => onChangeVoice(v.uri)}
                              className="flex-1 text-left min-w-0 cursor-pointer"
                            >
                              <div
                                className="text-xs font-semibold truncate"
                                style={{
                                  color: active
                                    ? 'var(--accent)'
                                    : 'var(--text-primary)',
                                }}
                              >
                                {v.name}
                              </div>
                              <div
                                className="text-[11px] truncate mt-0.5"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {v.tagline}
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => onPreviewGeminiVoice(v.id)}
                              disabled={isPreviewing}
                              aria-label={`${v.name} 미리듣기`}
                              className="px-2 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                              style={{
                                backgroundColor: 'var(--bg-elevated)',
                                borderColor: 'var(--border-strong)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {isPreviewing ? '재생 중' : '미리듣기'}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <p
                      className="text-[11px] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      무료 절약 모드 적용됨: 여러 문장을 한 번에 묶어 생성하고 기기에 자동 저장해 다시 들을 때 한도를 소모하지 않습니다.
                    </p>
                  </div>
                )}
              </div>
            )}

            {openPanel === 'sleep' && (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeSleepTimer({ type: 'off' });
                      setOpenPanel('none');
                    }}
                    className="py-2 rounded-lg text-xs font-medium border cursor-pointer"
                    style={{
                      backgroundColor:
                        sleepTimer.type === 'off'
                          ? 'var(--accent)'
                          : 'var(--bg-surface)',
                      color:
                        sleepTimer.type === 'off'
                          ? 'var(--accent-contrast)'
                          : 'var(--text-primary)',
                      borderColor:
                        sleepTimer.type === 'off'
                          ? 'var(--accent)'
                          : 'var(--border-hairline)',
                    }}
                  >
                    끄기
                  </button>
                  {SLEEP_MINUTES.map((mins) => {
                    const active =
                      sleepTimer.type === 'minutes' && sleepTimer.minutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          onChangeSleepTimer({ type: 'minutes', minutes: mins });
                          setOpenPanel('none');
                        }}
                        className="py-2 rounded-lg text-xs font-numeric font-medium border cursor-pointer"
                        style={{
                          backgroundColor: active
                            ? 'var(--accent)'
                            : 'var(--bg-surface)',
                          color: active
                            ? 'var(--accent-contrast)'
                            : 'var(--text-primary)',
                          borderColor: active
                            ? 'var(--accent)'
                            : 'var(--border-hairline)',
                        }}
                      >
                        {mins}분
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onChangeSleepTimer({ type: 'end_of_chapter' });
                    setOpenPanel('none');
                  }}
                  className="w-full py-2 rounded-lg text-xs font-medium border cursor-pointer"
                  style={{
                    backgroundColor:
                      sleepTimer.type === 'end_of_chapter'
                        ? 'var(--accent)'
                        : 'var(--bg-surface)',
                    color:
                      sleepTimer.type === 'end_of_chapter'
                        ? 'var(--accent-contrast)'
                        : 'var(--text-primary)',
                    borderColor:
                      sleepTimer.type === 'end_of_chapter'
                        ? 'var(--accent)'
                        : 'var(--border-hairline)',
                  }}
                >
                  현재 챕터가 끝나면 정지
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full-width top scrub slider */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-2">
        <input
          type="range"
          min={0}
          max={Math.max(0, totalSentences - 1)}
          value={currentIndex}
          onChange={(e) => onSeekSentence(Number(e.target.value))}
          aria-label="낭독 위치 이동"
          className="reader-slider w-full block"
        />
      </div>

      {/* Main compact transport bar */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
        {/* Left: Current chapter & progress */}
        <div className="hidden md:flex flex-col min-w-0 w-56">
          <span
            className="text-xs font-medium truncate"
            style={{ color: 'var(--text-primary)' }}
          >
            {currentChapterTitle || '본문'}
          </span>
          <span
            className="text-[11px] font-numeric"
            style={{ color: 'var(--text-muted)' }}
          >
            {totalSentences > 0 ? currentIndex + 1 : 0} / {totalSentences.toLocaleString()}문장 · {progressPercent}%
          </span>
        </div>

        {/* Center: Playback controls */}
        <div className="flex items-center gap-1 sm:gap-2 mx-auto md:mx-0">
          <button
            type="button"
            disabled={!hasPrevChapter}
            onClick={onPrevChapter}
            aria-label="이전 챕터"
            title="이전 챕터"
            className="p-2 rounded-lg transition-opacity disabled:opacity-30 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={currentIndex <= 0}
            onClick={onPrevSentence}
            aria-label="이전 문장"
            title="이전 문장 (←)"
            className="p-2 rounded-lg transition-opacity disabled:opacity-30 cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            disabled={!isSupported || totalSentences === 0}
            onClick={onTogglePlay}
            aria-label={isPlaying ? '일시정지' : '낭독 재생'}
            title={isPlaying ? '일시정지 (Space)' : '재생 (Space)'}
            className="w-11 h-11 rounded-full flex items-center justify-center transition-transform active:scale-95 disabled:opacity-40 cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            {isBuffering ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-5 h-5" />
            ) : (
              <Play className="w-5 h-5 translate-x-0.5" />
            )}
          </button>

          <button
            type="button"
            disabled={currentIndex >= totalSentences - 1}
            onClick={onNextSentence}
            aria-label="다음 문장"
            title="다음 문장 (→)"
            className="p-2 rounded-lg transition-opacity disabled:opacity-30 cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <button
            type="button"
            disabled={!hasNextChapter}
            onClick={onNextChapter}
            aria-label="다음 챕터"
            title="다음 챕터"
            className="p-2 rounded-lg transition-opacity disabled:opacity-30 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        {/* Right: ASMR, Speed, Voice, Sleep Timer */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => togglePanel('ambient')}
            aria-label="배경 ASMR 소리"
            title={
              ambient.isPlaying
                ? `배경음 재생 중: ${ambient.activeSummary}`
                : '배경 ASMR 설정'
            }
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            style={{
              backgroundColor:
                openPanel === 'ambient' || ambient.isPlaying
                  ? 'var(--accent-soft)'
                  : 'transparent',
              color:
                openPanel === 'ambient' || ambient.isPlaying
                  ? 'var(--accent)'
                  : 'var(--text-secondary)',
            }}
          >
            <CloudRain className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline max-w-[84px] truncate">
              {ambient.isPlaying ? ambient.activeSummary : '배경음'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => togglePanel('speed')}
            aria-label="낭독 설정 (배속, 높낮이, 볼륨)"
            title={`낭독 설정 · ${rate.toFixed(2)}x · 높낮이 ${pitch.toFixed(2)} · 볼륨 ${Math.round(volume * 100)}%`}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-numeric font-medium whitespace-nowrap transition-colors cursor-pointer"
            style={{
              backgroundColor:
                openPanel === 'speed' ? 'var(--accent-soft)' : 'transparent',
              color:
                openPanel === 'speed' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <Gauge className="w-3.5 h-3.5" />
            <span>{rate.toFixed(1)}x</span>
          </button>

          <button
            type="button"
            onClick={() => togglePanel('voice')}
            aria-label="음성 선택"
            title={`현재 음성: ${activeVoiceLabel}`}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            style={{
              backgroundColor:
                openPanel === 'voice' ? 'var(--accent-soft)' : 'transparent',
              color:
                openPanel === 'voice' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline max-w-[96px] truncate">
              {activeVoiceLabel}
            </span>
          </button>

          <button
            type="button"
            onClick={() => togglePanel('sleep')}
            aria-label="취침 타이머"
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            style={{
              backgroundColor:
                openPanel === 'sleep' || sleepTimer.type !== 'off'
                  ? 'var(--accent-soft)'
                  : 'transparent',
              color:
                openPanel === 'sleep' || sleepTimer.type !== 'off'
                  ? 'var(--accent)'
                  : 'var(--text-secondary)',
            }}
          >
            <Moon className="w-3.5 h-3.5" />
            <span className="font-numeric">{sleepLabel}</span>
          </button>
        </div>
      </div>

      {/* Inline TTS error alert with 1-click free voice fallback */}
      {(error || !isSupported) && (
        <div
          role="alert"
          className="px-4 py-2 text-xs border-t flex flex-wrap items-center justify-center gap-3"
          style={{
            borderColor: 'var(--border-hairline)',
            color: 'var(--danger)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <span>
            {error || '현재 브라우저에서는 음성 읽기를 지원하지 않습니다.'}
          </span>
          {(isQuotaError || isAiMode) && (
            <button
              type="button"
              onClick={onSwitchToFreeVoice}
              className="px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              무료 무제한 음성으로 바로 듣기
            </button>
          )}
        </div>
      )}
    </div>
  );
};
