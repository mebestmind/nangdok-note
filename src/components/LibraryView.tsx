import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Cloud,
  CloudRain,
  Headphones,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { BookMeta, ThemeMode } from '../types/ebook';
import { estimateReadingMinutes } from '../lib/textParser';
import type { AmbientAudioState } from '../hooks/useAmbientAudio';
import { AmbientAudioPanel } from './AmbientAudioPanel';
import { IS_STATIC_DEPLOY } from '../lib/deployMode';

interface LibraryViewProps {
  books: BookMeta[];
  loading: boolean;
  uploading: boolean;
  uploadError: string | null;
  theme: ThemeMode;
  rate: number;
  user: User | null;
  syncingCloud: boolean;
  ambient: AmbientAudioState;
  onChangeTheme: (theme: ThemeMode) => void;
  onOpenBook: (bookId: string, autoPlay?: boolean) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onDeleteBook: (bookId: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onRequestUpload: () => void;
}

type SortKey = 'recent' | 'title' | 'progress';

function formatRelativeDate(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return '방금 전';
  if (mins < 60) return `${mins}분 전`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  return new Date(ts).toLocaleDateString('ko-KR', {
    month: 'short',
    day: 'numeric',
  });
}

function getMonographPalette(seed: string): { bg: string; accent: string; line: string } {
  const palettes = [
    { bg: '#2C363F', accent: '#E4D8C4', line: '#4E5B66' },
    { bg: '#3E2F28', accent: '#EDE1CF', line: '#6A5347' },
    { bg: '#2F3A32', accent: '#E5DFD2', line: '#526356' },
    { bg: '#3B3240', accent: '#EAE0E8', line: '#615368' },
    { bg: '#463729', accent: '#F2E7D3', line: '#705A45' },
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return palettes[hash % palettes.length];
}

const BookCoverThumb: React.FC<{
  book: BookMeta;
  size?: 'lg' | 'md';
}> = ({ book, size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const mono = getMonographPalette(book.id + book.title);
  const showImage = Boolean(book.coverImage) && !imgFailed;

  const sizeClass =
    size === 'lg'
      ? 'w-32 sm:w-40 aspect-[3/4]'
      : 'w-20 sm:w-24 aspect-[3/4]';

  if (showImage && book.coverImage) {
    return (
      <div
        className={`${sizeClass} rounded-md overflow-hidden shrink-0 border`}
        style={{
          borderColor: 'var(--border-hairline)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        <img
          src={book.coverImage}
          alt={`${book.title} 표지`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-md shrink-0 flex flex-col justify-between p-3 border select-none`}
      style={{
        backgroundColor: mono.bg,
        borderColor: mono.line,
        color: mono.accent,
      }}
      aria-hidden="true"
    >
      <div
        className="text-[10px] tracking-widest uppercase opacity-75 font-numeric"
      >
        {book.format.toUpperCase()}
      </div>
      <div className="space-y-1.5">
        <div
          className="w-6 h-px opacity-60"
          style={{ backgroundColor: mono.accent }}
        />
        <div
          className={`font-editorial font-bold leading-snug line-clamp-3 ${
            size === 'lg' ? 'text-sm' : 'text-xs'
          }`}
        >
          {book.title}
        </div>
      </div>
      <div className="text-[10px] opacity-70 truncate">
        {book.author || '텍스트 전자책'}
      </div>
    </div>
  );
};

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  loading,
  uploading,
  uploadError,
  theme,
  rate,
  user,
  syncingCloud,
  ambient,
  onChangeTheme,
  onOpenBook,
  onUploadFiles,
  onDeleteBook,
  onSignIn,
  onSignOut,
  onRequestUpload,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('recent');
  const [isDragging, setIsDragging] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [ambientPanelOpen, setAmbientPanelOpen] = useState(false);

  const recentBook = useMemo(() => {
    if (books.length === 0) return null;
    return [...books].sort((a, b) => b.lastReadAt - a.lastReadAt)[0];
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? books.filter(
          (b) =>
            b.title.toLowerCase().includes(q) ||
            b.author.toLowerCase().includes(q),
        )
      : [...books];

    list.sort((a, b) => {
      if (sortKey === 'title') return a.title.localeCompare(b.title, 'ko');
      if (sortKey === 'progress') return b.progressPercent - a.progressPercent;
      return b.lastReadAt - a.lastReadAt;
    });
    return list;
  }, [books, searchQuery, sortKey]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-5 sm:px-8 py-10 sm:py-14 space-y-12">
      {/* Editorial Header Strip with Paper Theme Selector */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
        <div className="space-y-2.5 max-w-2xl">
          <p
            className="text-xs font-medium tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            개인 전자책 낭독 공간
          </p>
          <h1
            className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight"
            style={{ textWrap: 'balance', color: 'var(--text-primary)' }}
          >
            눈이 편안한 종이 위에, 고요히 흐르는 낭독
          </h1>
          <p
            className="text-sm sm:text-base leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            TXT와 마크다운 전자책을 불러와 문장 단위로 하이라이트하며 부드럽고 자연스러운 음성으로 바로 들어보세요.
          </p>
        </div>

        {/* Workspace utility strip: ASMR Audio, Theme selector & Mobile Sync */}
        <div className="flex flex-wrap items-center gap-3 shrink-0 relative">
          <div className="relative">
            <button
              type="button"
              onClick={() => setAmbientPanelOpen((v) => !v)}
              aria-label="배경 ASMR 설정"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  ambientPanelOpen || ambient.isPlaying
                    ? 'var(--accent-soft)'
                    : 'var(--bg-surface)',
                borderColor:
                  ambientPanelOpen || ambient.isPlaying
                    ? 'var(--accent)'
                    : 'var(--border-hairline)',
                color:
                  ambientPanelOpen || ambient.isPlaying
                    ? 'var(--accent)'
                    : 'var(--text-primary)',
              }}
            >
              <CloudRain className="w-3.5 h-3.5 shrink-0" />
              <span>
                {ambient.isPlaying ? ambient.activeSummary : '배경 ASMR'}
              </span>
            </button>

            {ambientPanelOpen && (
              <div className="absolute left-0 sm:left-auto sm:right-0 top-11 z-40">
                <AmbientAudioPanel
                  ambient={ambient}
                  onClose={() => setAmbientPanelOpen(false)}
                />
              </div>
            )}
          </div>

          <div
            className="inline-flex items-center p-1 rounded-lg border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
            role="group"
            aria-label="종이 테마 선택"
          >
            {(
              [
                { id: 'light', label: '라이트' },
                { id: 'sepia', label: '세피아' },
                { id: 'dark', label: '다크' },
              ] as const
            ).map((opt) => {
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className={IS_STATIC_DEPLOY ? 'hidden' : 'sm:hidden'}>
            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                className="text-xs font-medium underline underline-offset-4 cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                로그아웃
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 text-xs font-medium underline underline-offset-4 cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <Cloud className="w-3.5 h-3.5" />
                클라우드 동기화
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Tier 1: Continue Listening Hero + Upload Dropzone (Balanced 2-Column Split) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Featured Recent Book */}
        <div
          className="lg:col-span-7 rounded-xl border p-6 sm:p-8 flex flex-col justify-between gap-6"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          {loading ? (
            <div className="h-44 flex items-center justify-center text-sm" style={{ color: 'var(--text-muted)' }}>
              서재를 불러오는 중입니다...
            </div>
          ) : recentBook ? (
            <>
              <div className="flex flex-col sm:flex-row gap-6 items-start">
                <BookCoverThumb book={recentBook} size="lg" />
                <div className="flex-1 min-w-0 space-y-3">
                  <div
                    className="flex flex-wrap items-center gap-2 text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>이어듣기</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeDate(recentBook.lastReadAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{recentBook.format.toUpperCase()}</span>
                  </div>

                  <h2
                    className="font-editorial text-2xl sm:text-3xl font-bold leading-snug"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {recentBook.title}
                  </h2>

                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    {recentBook.author || '텍스트 전자책'}
                  </p>

                  <div
                    className="flex flex-wrap items-center gap-2 text-xs font-numeric pt-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>{recentBook.chapterCount}개 챕터</span>
                    <span aria-hidden="true">·</span>
                    <span>{recentBook.totalSentences.toLocaleString()}문장</span>
                    <span aria-hidden="true">·</span>
                    <span>약 {estimateReadingMinutes(recentBook.totalChars, rate)}분</span>
                  </div>

                  {/* Progress bar */}
                  <div className="pt-2 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-numeric">
                      <span style={{ color: 'var(--text-secondary)' }}>
                        진행률 {Math.round(recentBook.progressPercent)}%
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>
                        {Math.min(recentBook.lastSentenceIndex + 1, recentBook.totalSentences).toLocaleString()} / {recentBook.totalSentences.toLocaleString()}문장
                      </span>
                    </div>
                    <div
                      className="h-1.5 w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(recentBook.progressPercent, recentBook.lastSentenceIndex > 0 ? 2 : 0)}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                <button
                  type="button"
                  onClick={() => onOpenBook(recentBook.id, true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <Headphones className="w-4 h-4" />
                  <span>{recentBook.lastSentenceIndex > 0 ? '이어듣기 시작' : '낭독 시작하기'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenBook(recentBook.id, false)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium border whitespace-nowrap transition-colors cursor-pointer"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'transparent',
                  }}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>본문 열기</span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-start justify-center gap-3 py-8">
              <h2 className="font-editorial text-2xl font-bold">서재가 비어 있습니다</h2>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                오른쪽 영역에 TXT 또는 마크다운 전자책 파일을 올려 첫 번째 낭독을 시작해 보세요.
              </p>
            </div>
          )}
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="lg:col-span-5 rounded-xl border border-dashed p-6 sm:p-8 flex flex-col justify-between gap-6 transition-colors"
          style={{
            backgroundColor: isDragging ? 'var(--accent-soft)' : 'var(--bg-surface)',
            borderColor: isDragging ? 'var(--accent)' : 'var(--border-strong)',
          }}
        >
          <div className="space-y-3">
            <div
              className="w-11 h-11 rounded-lg flex items-center justify-center border"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--accent)',
              }}
            >
              <Upload className="w-5 h-5" />
            </div>

            <div className="space-y-1.5">
              <h2 className="font-editorial text-xl font-bold">
                TXT · 마크다운 전자책 추가
              </h2>
              <p
                className="text-sm leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                파일을 이 영역에 끌어다 놓거나 아래 버튼을 눌러 불러오세요. 한국어 UTF-8 및 EUC-KR 인코딩과 챕터 목차를 자동으로 인식합니다.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {uploadError && (
              <p
                role="alert"
                className="text-xs leading-relaxed font-medium"
                style={{ color: 'var(--danger)' }}
              >
                {uploadError}
              </p>
            )}

            <button
              type="button"
              disabled={uploading}
              onClick={onRequestUpload}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium border transition-colors cursor-pointer disabled:opacity-60"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <Upload className="w-4 h-4" />
              <span>{uploading ? '파일 분석 및 저장 중...' : '파일 선택하기 (.txt, .md)'}</span>
            </button>

            <div
              className="flex items-center justify-between text-xs pt-1"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>
                {user
                  ? syncingCloud
                    ? '클라우드 서재 동기화 중...'
                    : `${user.displayName || '계정'} 서재에 자동 동기화됨`
                  : IS_STATIC_DEPLOY
                    ? '이 기기의 브라우저에 저장됨'
                    : '브라우저에 즉시 저장됨 · 로그인 시 기기 간 동기화'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Tier 2: Full Personal Bookshelf */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <h2 className="font-editorial text-2xl font-bold">내 서재</h2>
            <span className="text-xs font-numeric" style={{ color: 'var(--text-muted)' }}>
              총 {books.length}권
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative flex-1 sm:flex-initial">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="제목 또는 저자 검색"
                aria-label="서재 검색"
                className="w-full sm:w-56 pl-9 pr-3 py-2 text-sm rounded-lg border focus:outline-none"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {/* Sort segmented control */}
            <div
              className="inline-flex items-center p-1 rounded-lg border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
              role="group"
              aria-label="정렬 기준"
            >
              {(
                [
                  { id: 'recent', label: '최근 순' },
                  { id: 'title', label: '제목 순' },
                  { id: 'progress', label: '진행률 순' },
                ] as const
              ).map((opt) => {
                const active = sortKey === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortKey(opt.id)}
                    className="px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {filteredBooks.length === 0 ? (
          <div
            className="rounded-xl border py-14 px-6 text-center space-y-2"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <p className="font-editorial text-lg font-bold">
              {searchQuery ? '검색 결과가 없습니다' : '저장된 전자책이 없습니다'}
            </p>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              {searchQuery
                ? '다른 검색어로 다시 찾아보세요.'
                : 'TXT 또는 마크다운 파일을 불러와 서재를 채워보세요.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredBooks.map((book) => {
              const isConfirming = confirmDeleteId === book.id;
              return (
                <article
                  key={book.id}
                  className="group rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <div
                    onClick={() => onOpenBook(book.id, false)}
                    className="flex gap-4 items-start cursor-pointer"
                  >
                    <BookCoverThumb book={book} size="md" />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <h3 className="font-editorial text-lg font-bold leading-snug line-clamp-2 group-hover:underline underline-offset-4">
                        {book.title}
                      </h3>
                      <p
                        className="text-xs truncate"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {book.author || '텍스트 전자책'}
                      </p>
                      <div
                        className="flex flex-wrap items-center gap-1.5 text-xs pt-1"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span className="font-numeric">{book.chapterCount}장</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-numeric">
                          약 {estimateReadingMinutes(book.totalChars, rate)}분
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{book.format.toUpperCase()}</span>
                      </div>
                    </div>
                  </div>

                  {/* Progress & footer actions */}
                  <div className="space-y-3 pt-3 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span style={{ color: 'var(--text-muted)' }}>
                          {formatRelativeDate(book.lastReadAt)}
                        </span>
                        <span className="font-numeric font-medium" style={{ color: 'var(--text-secondary)' }}>
                          {Math.round(book.progressPercent)}%
                        </span>
                      </div>
                      <div
                        className="h-1 w-full rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(book.progressPercent, book.lastSentenceIndex > 0 ? 2 : 0)}%`,
                            backgroundColor: 'var(--accent)',
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onOpenBook(book.id, true)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer hover:underline underline-offset-4"
                          style={{ color: 'var(--accent)' }}
                        >
                          <Headphones className="w-3.5 h-3.5" />
                          <span>{book.lastSentenceIndex > 0 ? '이어듣기' : '낭독 듣기'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenBook(book.id, false)}
                          className="text-xs font-medium whitespace-nowrap cursor-pointer hover:underline underline-offset-4"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          읽기
                        </button>
                      </div>

                      {isConfirming ? (
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteBook(book.id);
                            }}
                            className="font-semibold cursor-pointer"
                            style={{ color: 'var(--danger)' }}
                          >
                            삭제 확인
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            취소
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(book.id)}
                          aria-label={`${book.title} 삭제`}
                          className="p-1.5 rounded-md opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
};
