import React from 'react';
import {
  BookOpen,
  CloudRain,
  Coffee,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Trees,
  Volume2,
  X,
} from 'lucide-react';
import {
  AMBIENT_PRESETS,
  AMBIENT_TRACKS,
  type AmbientAudioState,
  type AmbientTrackId,
} from '../hooks/useAmbientAudio';

interface AmbientAudioPanelProps {
  ambient: AmbientAudioState;
  onClose: () => void;
}

const TRACK_ICONS: Record<AmbientTrackId, React.ReactNode> = {
  rain: <CloudRain className="w-4 h-4 shrink-0" />,
  cafe: <Coffee className="w-4 h-4 shrink-0" />,
  fireplace: <Flame className="w-4 h-4 shrink-0" />,
  forest: <Trees className="w-4 h-4 shrink-0" />,
  library: <BookOpen className="w-4 h-4 shrink-0" />,
};

export const AmbientAudioPanel: React.FC<AmbientAudioPanelProps> = ({
  ambient,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-label="배경 ASMR 오디오 플레이어"
      className="w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border p-5 space-y-5 shadow-xl"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="font-editorial text-base font-bold leading-tight">
            배경 ASMR 사운드
          </h4>
          <p
            className="text-[11px] mt-0.5 truncate"
            style={{ color: 'var(--text-muted)' }}
          >
            {ambient.isPlaying
              ? `재생 중 · ${ambient.activeSummary}`
              : '여러 소리를 섞어 나만의 독서 공간을 만드세요'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="배경 ASMR 닫기"
          className="p-1.5 rounded-lg cursor-pointer shrink-0"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Master Play / Pause + Master Volume */}
      <div
        className="flex items-center gap-3 p-3 rounded-lg border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <button
          type="button"
          onClick={ambient.togglePlay}
          aria-label={ambient.isPlaying ? '배경음 일시정지' : '배경음 재생'}
          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
          style={{
            backgroundColor: ambient.isPlaying
              ? 'var(--accent)'
              : 'var(--bg-elevated)',
            color: ambient.isPlaying
              ? 'var(--accent-contrast)'
              : 'var(--text-primary)',
            border: ambient.isPlaying
              ? 'none'
              : '1px solid var(--border-strong)',
          }}
        >
          {ambient.isPlaying ? (
            <Pause className="w-4 h-4" />
          ) : (
            <Play className="w-4 h-4 translate-x-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span
              className="inline-flex items-center gap-1.5 font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>전체 음량</span>
            </span>
            <span
              className="font-numeric text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {Math.round(ambient.masterVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={ambient.masterVolume}
            onChange={(e) => ambient.setMasterVolume(Number(e.target.value))}
            aria-label="배경음 전체 음량"
            className="reader-slider w-full"
          />
        </div>
      </div>

      {/* Curated Presets */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span
            className="text-xs font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            추천 조합
          </span>
          {ambient.activeTrackCount > 0 && (
            <button
              type="button"
              onClick={ambient.resetTracks}
              className="inline-flex items-center gap-1 text-[11px] cursor-pointer hover:underline"
              style={{ color: 'var(--text-muted)' }}
            >
              <RotateCcw className="w-3 h-3" />
              <span>초기화</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {AMBIENT_PRESETS.map((preset) => {
            const isExactPreset =
              ambient.isPlaying &&
              (Object.keys(preset.volumes) as AmbientTrackId[]).every(
                (k) => Math.abs(ambient.volumes[k] - preset.volumes[k]) < 0.05,
              );
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => ambient.applyPreset(preset)}
                className="px-2.5 py-2 rounded-lg border text-xs font-medium text-left whitespace-nowrap truncate transition-colors cursor-pointer"
                style={{
                  backgroundColor: isExactPreset
                    ? 'var(--accent-soft)'
                    : 'var(--bg-surface)',
                  borderColor: isExactPreset
                    ? 'var(--accent)'
                    : 'var(--border-hairline)',
                  color: isExactPreset
                    ? 'var(--accent)'
                    : 'var(--text-primary)',
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Individual Soundscape Channels */}
      <div className="space-y-3">
        <span
          className="text-xs font-medium block"
          style={{ color: 'var(--text-secondary)' }}
        >
          사운드 믹서
        </span>
        <div className="space-y-3">
          {AMBIENT_TRACKS.map((track) => {
            const value = ambient.volumes[track.id];
            const active = value > 0.01;
            return (
              <div key={track.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      ambient.setTrackVolume(track.id, active ? 0 : 0.55)
                    }
                    className="inline-flex items-center gap-2 min-w-0 text-left cursor-pointer group"
                    style={{
                      color: active
                        ? 'var(--accent)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    {TRACK_ICONS[track.id]}
                    <span className={active ? 'font-semibold' : 'font-medium'}>
                      {track.label}
                    </span>
                  </button>
                  <span
                    className="font-numeric text-[11px] shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {Math.round(value * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={value}
                  onChange={(e) =>
                    ambient.setTrackVolume(track.id, Number(e.target.value))
                  }
                  aria-label={`${track.label} 음량`}
                  className="reader-slider w-full"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Voice Ducking Toggle */}
      <div
        className="flex items-center justify-between gap-3 pt-3 border-t"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div>
          <p className="text-xs font-medium">낭독 중 배경음 자동 낮춤</p>
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            음성 낭독이 흐를 때 배경음을 은은하게 줄여줍니다
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={ambient.duckOnSpeech}
          onClick={() => ambient.setDuckOnSpeech(!ambient.duckOnSpeech)}
          className="w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer"
          style={{
            backgroundColor: ambient.duckOnSpeech
              ? 'var(--accent)'
              : 'var(--border-strong)',
          }}
        >
          <span
            className={`block w-5 h-5 rounded-full transition-transform ${
              ambient.duckOnSpeech ? 'translate-x-4' : 'translate-x-0'
            }`}
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          />
        </button>
      </div>
    </div>
  );
};
