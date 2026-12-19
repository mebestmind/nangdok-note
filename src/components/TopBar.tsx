import React from 'react';
import { Upload } from 'lucide-react';
import type { User } from 'firebase/auth';
import { IS_STATIC_DEPLOY } from '../lib/deployMode';

interface TopBarProps {
  activeView: 'library' | 'reader';
  hasActiveBook: boolean;
  user: User | null;
  authLoading: boolean;
  onNavigateLibrary: () => void;
  onNavigateReader: () => void;
  onRequestUpload: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  hasActiveBook,
  user,
  authLoading,
  onNavigateLibrary,
  onNavigateReader,
  onRequestUpload,
  onSignIn,
  onSignOut,
}) => {
  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 92%, transparent)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={onNavigateLibrary}
          className="font-editorial text-xl font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4"
          style={{ color: 'var(--text-primary)' }}
        >
          낭독서재
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="주요 메뉴"
          className="flex items-center gap-6 text-sm font-medium overflow-x-auto"
        >
          <button
            type="button"
            onClick={onNavigateLibrary}
            className="whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer"
            style={{
              color:
                activeView === 'library'
                  ? 'var(--text-primary)'
                  : 'var(--text-muted)',
              borderColor:
                activeView === 'library' ? 'var(--accent)' : 'transparent',
            }}
          >
            내 서재
          </button>

          {hasActiveBook && (
            <button
              type="button"
              onClick={onNavigateReader}
              className="whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer"
              style={{
                color:
                  activeView === 'reader'
                    ? 'var(--text-primary)'
                    : 'var(--text-muted)',
                borderColor:
                  activeView === 'reader' ? 'var(--accent)' : 'transparent',
              }}
            >
              읽는 중인 책
            </button>
          )}

          {!IS_STATIC_DEPLOY && !authLoading &&
            (user ? (
              <button
                type="button"
                onClick={onSignOut}
                title={`${user.displayName || user.email || '계정'} 동기화 중 · 클릭하여 로그아웃`}
                className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:underline transition-colors cursor-pointer hidden sm:inline-block"
                style={{ color: 'var(--text-secondary)' }}
              >
                로그아웃
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:underline transition-colors cursor-pointer hidden sm:inline-block"
                style={{ color: 'var(--text-secondary)' }}
              >
                동기화 로그인
              </button>
            ))}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onRequestUpload}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>책 불러오기</span>
          </button>
        </div>
      </div>
    </header>
  );
};
