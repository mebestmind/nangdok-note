import React from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { FontFamilyMode, ReaderSettings, ThemeMode } from '../types/ebook';

interface ReaderSettingsPopoverProps {
  settings: ReaderSettings;
  onUpdate: (patch: Partial<ReaderSettings>) => void;
  onClose: () => void;
}

const THEME_OPTIONS: {
  id: ThemeMode;
  label: string;
  swatchBg: string;
  swatchText: string;
  swatchBorder: string;
}[] = [
  {
    id: 'light',
    label: '라이트',
    swatchBg: '#FBF9F5',
    swatchText: '#1C1917',
    swatchBorder: '#E5DED2',
  },
  {
    id: 'sepia',
    label: '세피아',
    swatchBg: '#F2E9D8',
    swatchText: '#33271D',
    swatchBorder: '#D7C7AC',
  },
  {
    id: 'dark',
    label: '다크',
    swatchBg: '#171513',
    swatchText: '#E8E2D9',
    swatchBorder: '#322D28',
  },
];

export const ReaderSettingsPopover: React.FC<ReaderSettingsPopoverProps> = ({
  settings,
  onUpdate,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-label="보기 설정"
      className="w-80 max-w-[calc(100vw-2rem)] rounded-xl border p-5 space-y-5 shadow-lg"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        color: 'var(--text-primary)',
      }}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">보기 및 종이 테마 설정</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="보기 설정 닫기"
          className="p-1 rounded-md cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Theme Picker */}
      <div className="space-y-2">
        <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          종이 색상
        </span>
        <div className="grid grid-cols-3 gap-2">
          {THEME_OPTIONS.map((item) => {
            const active = settings.theme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onUpdate({ theme: item.id })}
                className="flex flex-col items-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs font-medium transition-all cursor-pointer"
                style={{
                  backgroundColor: item.swatchBg,
                  color: item.swatchText,
                  borderColor: active ? 'var(--accent)' : item.swatchBorder,
                  boxShadow: active ? '0 0 0 1px var(--accent)' : 'none',
                }}
              >
                <span className="font-editorial text-sm font-bold">가</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Font Family */}
      <div className="space-y-2">
        <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          본문 서체
        </span>
        <div
          className="grid grid-cols-2 gap-1.5 p-1 rounded-lg border"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          {(
            [
              { id: 'serif', label: '명조체 (바탕)', className: 'font-editorial' },
              { id: 'sans', label: '고딕체 (산스)', className: 'font-clean' },
            ] as { id: FontFamilyMode; label: string; className: string }[]
          ).map((f) => {
            const active = settings.fontFamily === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onUpdate({ fontFamily: f.id })}
                className={`py-2 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${f.className}`}
                style={{
                  backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Font Size */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
            글자 크기
          </span>
          <span className="font-numeric" style={{ color: 'var(--text-muted)' }}>
            {settings.fontSize}px
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              onUpdate({ fontSize: Math.max(15, settings.fontSize - 1) })
            }
            aria-label="글자 크기 줄이기"
            className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer"
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={15}
            max={26}
            step={1}
            value={settings.fontSize}
            onChange={(e) => onUpdate({ fontSize: Number(e.target.value) })}
            aria-label="글자 크기 조절"
            className="reader-slider flex-1"
          />
          <button
            type="button"
            onClick={() =>
              onUpdate({ fontSize: Math.min(26, settings.fontSize + 1) })
            }
            aria-label="글자 크기 키우기"
            className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer"
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Line Height */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
            줄 간격
          </span>
          <span className="font-numeric" style={{ color: 'var(--text-muted)' }}>
            {settings.lineHeight.toFixed(1)}
          </span>
        </div>
        <input
          type="range"
          min={1.5}
          max={2.3}
          step={0.1}
          value={settings.lineHeight}
          onChange={(e) =>
            onUpdate({ lineHeight: Number(Number(e.target.value).toFixed(1)) })
          }
          aria-label="줄 간격 조절"
          className="reader-slider w-full"
        />
      </div>

      {/* Auto-scroll Toggle */}
      <div
        className="flex items-center justify-between pt-3 border-t"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div>
          <p className="text-xs font-medium">읽는 문장 자동 스크롤</p>
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            낭독 위치에 맞춰 화면을 부드럽게 따라갑니다
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.autoScroll}
          onClick={() => onUpdate({ autoScroll: !settings.autoScroll })}
          className="w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer"
          style={{
            backgroundColor: settings.autoScroll
              ? 'var(--accent)'
              : 'var(--border-strong)',
          }}
        >
          <span
            className={`block w-5 h-5 rounded-full transition-transform ${
              settings.autoScroll ? 'translate-x-4' : 'translate-x-0'
            }`}
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          />
        </button>
      </div>
    </div>
  );
};
