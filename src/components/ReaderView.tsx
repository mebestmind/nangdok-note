import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  LocateFixed,
  PanelLeft,
  Type,
} from 'lucide-react';
import type {
  BookMeta,
  BookmarkItem,
  ChapterItem,
  ParsedBook,
  ReaderSettings,
} from '../types/ebook';
import { useSpeechReader } from '../hooks/useSpeechReader';
import type { AmbientAudioState } from '../hooks/useAmbientAudio';
import { ReaderSidebar } from './ReaderSidebar';
import { ReaderSettingsPopover } from './ReaderSettingsPopover';
import { AudioControlBar } from './AudioControlBar';

interface ReaderViewProps {
  book: BookMeta;
  parsed: ParsedBook;
  bookmarks: BookmarkItem[];
  settings: ReaderSettings;
  ambient: AmbientAudioState;
  autoStartPlayback: boolean;
  onAutoStartConsumed: () => void;
  onSpeechPlayingChange: (playing: boolean) => void;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onProgressChange: (
    bookId: string,
    sentenceIndex: number,
    progressPercent: number,
  ) => void;
  onAddBookmark: (
    chapterTitle: string,
    sentenceIndex: number,
    excerpt: string,
    note: string,
  ) => void;
  onUpdateBookmarkNote: (bookmarkId: string, note: string) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onBackToLibrary: () => void;
  onNotify: (message: string) => void;
}

export const ReaderView: React.FC<ReaderViewProps> = ({
  book,
  parsed,
  bookmarks,
  settings,
  ambient,
  autoStartPlayback,
  onAutoStartConsumed,
  onSpeechPlayingChange,
  onUpdateSettings,
  onProgressChange,
  onAddBookmark,
  onUpdateBookmarkNote,
  onDeleteBookmark,
  onBackToLibrary,
  onNotify,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [sidebarTab, setSidebarTab] = useState<'toc' | 'bookmarks'>('toc');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);

  const sentenceElementsRef = useRef<Map<number, HTMLElement>>(new Map());
  const programmaticScrollRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  const { sentences, chapters, paragraphs } = parsed;

  const handleSentenceChange = useCallback(
    (idx: number) => {
      const pct =
        sentences.length > 1
          ? (idx / (sentences.length - 1)) * 100
          : sentences.length === 1
            ? 100
            : 0;
      onProgressChange(book.id, idx, Number(pct.toFixed(1)));
    },
    [book.id, onProgressChange, sentences.length],
  );

  const handleSleepTimerEnd = useCallback(
    (reason: 'time' | 'chapter') => {
      if (ambient.isPlaying) {
        ambient.fadeOutAndStop(2.0);
      }
      if (reason === 'chapter') {
        onNotify('현재 챕터를 마쳐 낭독과 배경음을 멈췄습니다.');
      } else {
        onNotify('취침 타이머가 종료되어 낭독과 배경음을 멈췄습니다.');
      }
    },
    [ambient, onNotify],
  );

  const handleFinishBook = useCallback(() => {
    onNotify('책의 마지막 문장까지 모두 읽었습니다.');
  }, [onNotify]);

  const speech = useSpeechReader({
    sentences,
    initialSentenceIndex: book.lastSentenceIndex,
    voiceURI: settings.voiceURI,
    rate: settings.rate,
    pitch: settings.pitch,
    volume: settings.volume,
    onSentenceChange: handleSentenceChange,
    onSleepTimerEnd: handleSleepTimerEnd,
    onFinishBook: handleFinishBook,
  });

  // Sync TTS speaking state for smooth ASMR voice ducking
  useEffect(() => {
    onSpeechPlayingChange(speech.isPlaying);
    return () => {
      onSpeechPlayingChange(false);
    };
  }, [speech.isPlaying, onSpeechPlayingChange]);

  // Trigger autoplay if opened via "이어듣기 시작"
  useEffect(() => {
    if (autoStartPlayback && sentences.length > 0) {
      speech.playFrom(book.lastSentenceIndex);
      onAutoStartConsumed();
    }
  }, [autoStartPlayback, book.lastSentenceIndex, onAutoStartConsumed, sentences.length, speech]);

  const currentSentence = sentences[speech.currentIndex] ?? sentences[0];
  const currentChapterIndex = currentSentence?.chapterIndex ?? 0;
  const currentChapter = chapters[currentChapterIndex];

  const bookmarkedSentenceSet = useMemo(() => {
    return new Set(bookmarks.map((b) => b.sentenceIndex));
  }, [bookmarks]);

  const isCurrentBookmarked = bookmarkedSentenceSet.has(speech.currentIndex);

  const scrollToSentence = useCallback((sentenceIndex: number, smooth = true) => {
    const el = sentenceElementsRef.current.get(sentenceIndex);
    if (!el) return;
    programmaticScrollRef.current = true;
    el.scrollIntoView({
      behavior: smooth ? 'smooth' : 'auto',
      block: 'center',
    });
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 600);
  }, []);

  // Auto-scroll when current sentence changes
  useEffect(() => {
    if (!settings.autoScroll || autoScrollPaused) return;
    scrollToSentence(speech.currentIndex, true);
  }, [speech.currentIndex, settings.autoScroll, autoScrollPaused, scrollToSentence]);

  // Initial scroll to saved position on book load
  useEffect(() => {
    if (book.lastSentenceIndex > 0) {
      const id = window.setTimeout(() => {
        scrollToSentence(book.lastSentenceIndex, false);
      }, 80);
      return () => window.clearTimeout(id);
    }
  }, [book.id, book.lastSentenceIndex, scrollToSentence]);

  // Pause auto-scroll when the user manually scrolls away while listening
  useEffect(() => {
    const handleUserScroll = () => {
      if (programmaticScrollRef.current) return;
      const el = sentenceElementsRef.current.get(speech.currentIndex);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const inComfortZone =
        rect.top >= 96 && rect.bottom <= window.innerHeight - 130;
      if (!inComfortZone && settings.autoScroll) {
        setAutoScrollPaused(true);
      } else if (inComfortZone) {
        setAutoScrollPaused(false);
      }
    };

    window.addEventListener('wheel', handleUserScroll, { passive: true });
    window.addEventListener('touchmove', handleUserScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', handleUserScroll);
      window.removeEventListener('touchmove', handleUserScroll);
    };
  }, [speech.currentIndex, settings.autoScroll]);

  const handleSelectChapter = useCallback(
    (chapter: ChapterItem) => {
      setAutoScrollPaused(false);
      if (speech.isPlaying) {
        speech.playFrom(chapter.startSentenceIndex);
      } else {
        handleSentenceChange(chapter.startSentenceIndex);
        speech.playFrom(chapter.startSentenceIndex);
      }
      scrollToSentence(chapter.startSentenceIndex, true);
      if (window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    },
    [handleSentenceChange, scrollToSentence, speech],
  );

  const handleSelectBookmark = useCallback(
    (bm: BookmarkItem) => {
      setAutoScrollPaused(false);
      speech.playFrom(bm.sentenceIndex);
      scrollToSentence(bm.sentenceIndex, true);
      if (window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    },
    [scrollToSentence, speech],
  );

  const handleQuickBookmark = useCallback(
    (note = '') => {
      if (!currentSentence) return;
      onAddBookmark(
        currentChapter?.title || book.title,
        currentSentence.index,
        currentSentence.text,
        note,
      );
    },
    [book.title, currentChapter?.title, currentSentence, onAddBookmark],
  );

  const handlePrevChapter = useCallback(() => {
    if (currentChapterIndex <= 0) return;
    const prev = chapters[currentChapterIndex - 1];
    if (prev) {
      setAutoScrollPaused(false);
      speech.playFrom(prev.startSentenceIndex);
      scrollToSentence(prev.startSentenceIndex, true);
    }
  }, [chapters, currentChapterIndex, scrollToSentence, speech]);

  const handleNextChapter = useCallback(() => {
    if (currentChapterIndex >= chapters.length - 1) return;
    const next = chapters[currentChapterIndex + 1];
    if (next) {
      setAutoScrollPaused(false);
      speech.playFrom(next.startSentenceIndex);
      scrollToSentence(next.startSentenceIndex, true);
    }
  }, [chapters, currentChapterIndex, scrollToSentence, speech]);

  const handleSeekSentence = useCallback(
    (sentenceIndex: number) => {
      setAutoScrollPaused(false);
      speech.playFrom(sentenceIndex);
      scrollToSentence(sentenceIndex, true);
    },
    [scrollToSentence, speech],
  );

  // Keyboard shortcuts when not focused on form inputs
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        speech.togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        speech.nextSentence();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        speech.prevSentence();
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        handleQuickBookmark('');
      } else if (e.code === 'Escape') {
        setSettingsOpen(false);
        if (window.innerWidth < 1024) setSidebarOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleQuickBookmark, speech]);

  const progressPercent =
    sentences.length > 1
      ? (speech.currentIndex / (sentences.length - 1)) * 100
      : sentences.length === 1
        ? 100
        : 0;

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col">
      {/* Thin top reading depth bar */}
      <div
        className="h-0.5 w-full sticky top-16 z-20"
        style={{ backgroundColor: 'var(--border-hairline)' }}
      >
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${progressPercent}%`,
            backgroundColor: 'var(--accent)',
          }}
        />
      </div>

      {/* Reader Workspace Sub-header */}
      <div
        className="sticky top-[66px] z-20 border-b backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 92%, transparent)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                speech.pause();
                onBackToLibrary();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">서재</span>
            </button>

            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="목차 및 책갈피 패널 토글"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              style={{
                backgroundColor: sidebarOpen
                  ? 'var(--accent-soft)'
                  : 'transparent',
                color: sidebarOpen ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <PanelLeft className="w-4 h-4" />
              <span>목차 · 책갈피</span>
            </button>
          </div>

          {/* Center Book & Chapter Title */}
          <div className="hidden md:flex items-center gap-2 min-w-0 text-xs">
            <span
              className="font-editorial font-bold truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {book.title}
            </span>
            {currentChapter && (
              <>
                <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                  ·
                </span>
                <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                  {currentChapter.title}
                </span>
              </>
            )}
          </div>

          {/* Right Quick Bookmark & Appearance Popover */}
          <div className="flex items-center gap-1.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => handleQuickBookmark('')}
              title="현재 문장 책갈피 저장 (B)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
              style={{
                color: isCurrentBookmarked
                  ? 'var(--accent)'
                  : 'var(--text-secondary)',
                backgroundColor: isCurrentBookmarked
                  ? 'var(--accent-soft)'
                  : 'transparent',
              }}
            >
              {isCurrentBookmarked ? (
                <BookmarkCheck className="w-4 h-4" />
              ) : (
                <Bookmark className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">책갈피</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              aria-label="보기 및 테마 설정"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
              style={{
                backgroundColor: settingsOpen
                  ? 'var(--accent-soft)'
                  : 'transparent',
                color: settingsOpen ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <Type className="w-4 h-4" />
              <span>보기 설정</span>
            </button>

            {settingsOpen && (
              <div className="absolute right-0 top-11 z-40">
                <ReaderSettingsPopover
                  settings={settings}
                  onUpdate={onUpdateSettings}
                  onClose={() => setSettingsOpen(false)}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Layout: Sidebar + Centered Paper Reading Column */}
      <div className="flex-1 flex items-start relative">
        <ReaderSidebar
          isOpen={sidebarOpen}
          activeTab={sidebarTab}
          chapters={chapters}
          currentChapterIndex={currentChapterIndex}
          bookmarks={bookmarks}
          currentSentenceExcerpt={currentSentence?.text || ''}
          onChangeTab={setSidebarTab}
          onClose={() => setSidebarOpen(false)}
          onSelectChapter={handleSelectChapter}
          onSelectBookmark={handleSelectBookmark}
          onAddBookmark={(note) => handleQuickBookmark(note)}
          onUpdateBookmarkNote={onUpdateBookmarkNote}
          onDeleteBookmark={onDeleteBookmark}
        />

        {/* Reading Canvas */}
        <article className="flex-1 min-w-0 px-5 sm:px-10 pt-10 sm:pt-14 pb-40">
          <div className="max-w-[680px] mx-auto">
            {/* Archival Monograph Header */}
            <header
              className="pb-8 mb-10 border-b space-y-3"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              <div
                className="flex flex-wrap items-center gap-2 text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                <span>{book.author || '텍스트 전자책'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-numeric">{chapters.length}개 챕터</span>
                <span aria-hidden="true">·</span>
                <span className="font-numeric">
                  {sentences.length.toLocaleString()}문장
                </span>
              </div>
              <h1
                className="font-editorial text-3xl sm:text-4xl font-bold leading-tight tracking-tight"
                style={{ textWrap: 'balance', color: 'var(--text-primary)' }}
              >
                {book.title}
              </h1>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                아무 문장이나 클릭하면 해당 위치부터 바로 낭독합니다 · 단축키 Space 재생/일시정지, ←/→ 문장 이동, B 책갈피
              </p>
            </header>

            {/* Book Body Paragraphs & Highlighted Sentences */}
            <div
              className={
                settings.fontFamily === 'serif' ? 'font-editorial' : 'font-clean'
              }
              style={{
                fontSize: `${settings.fontSize}px`,
                lineHeight: settings.lineHeight,
              }}
            >
              {paragraphs.map((paraSentences, pIdx) => {
                const first = paraSentences[0];
                if (!first) return null;

                if (first.isHeading) {
                  const isActive = first.index === speech.currentIndex;
                  const headingClass =
                    first.headingLevel === 1
                      ? 'text-2xl sm:text-3xl font-bold mt-12 mb-6'
                      : first.headingLevel === 2
                        ? 'text-xl sm:text-2xl font-bold mt-10 mb-5'
                        : 'text-lg sm:text-xl font-semibold mt-8 mb-4';

                  return (
                    <div
                      key={`p-${pIdx}`}
                      ref={(node) => {
                        if (node) sentenceElementsRef.current.set(first.index, node);
                        else sentenceElementsRef.current.delete(first.index);
                      }}
                      onClick={() => {
                        setAutoScrollPaused(false);
                        speech.playFrom(first.index);
                      }}
                      className={`font-editorial cursor-pointer rounded-md px-2 py-1 -mx-2 transition-colors ${headingClass}`}
                      style={{
                        backgroundColor: isActive
                          ? 'var(--highlight-bg)'
                          : 'transparent',
                        color: isActive
                          ? 'var(--highlight-text)'
                          : 'var(--text-primary)',
                        boxShadow: isActive
                          ? 'inset 0 0 0 1px var(--highlight-border)'
                          : 'none',
                      }}
                    >
                      {first.text}
                    </div>
                  );
                }

                return (
                  <p key={`p-${pIdx}`} className="mb-6 break-keep">
                    {paraSentences.map((sentence, sOffset) => {
                      const isActive = sentence.index === speech.currentIndex;
                      const isBookmarked = bookmarkedSentenceSet.has(sentence.index);

                      return (
                        <React.Fragment key={sentence.index}>
                          <span
                            ref={(node) => {
                              if (node)
                                sentenceElementsRef.current.set(
                                  sentence.index,
                                  node,
                                );
                              else
                                sentenceElementsRef.current.delete(
                                  sentence.index,
                                );
                            }}
                            onClick={() => {
                              setAutoScrollPaused(false);
                              speech.playFrom(sentence.index);
                            }}
                            className="cursor-pointer rounded px-0.5 py-0.5 transition-colors hover:underline decoration-1 underline-offset-4"
                            style={{
                              backgroundColor: isActive
                                ? 'var(--highlight-bg)'
                                : 'transparent',
                              color: isActive
                                ? 'var(--highlight-text)'
                                : 'var(--text-primary)',
                              boxShadow: isActive
                                ? '0 0 0 1px var(--highlight-border)'
                                : 'none',
                            }}
                          >
                            {isBookmarked && (
                              <Bookmark
                                className="inline-block w-3.5 h-3.5 mr-1 -translate-y-0.5"
                                style={{ color: 'var(--accent)' }}
                                aria-label="책갈피된 문장"
                              />
                            )}
                            {sentence.text}
                          </span>
                          {sOffset < paraSentences.length - 1 ? ' ' : ''}
                        </React.Fragment>
                      );
                    })}
                  </p>
                );
              })}
            </div>
          </div>
        </article>
      </div>

      {/* Floating Re-center button when user scrolls away from active narration */}
      {autoScrollPaused && (
        <button
          type="button"
          onClick={() => {
            setAutoScrollPaused(false);
            scrollToSentence(speech.currentIndex, true);
          }}
          className="fixed bottom-24 right-5 sm:right-8 z-30 inline-flex items-center gap-2 px-4 py-2.5 rounded-full border text-xs font-medium shadow-md transition-transform hover:scale-105 cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--accent)',
          }}
        >
          <LocateFixed className="w-3.5 h-3.5" />
          <span>읽는 위치로 돌아가기</span>
        </button>
      )}

      {/* Fixed Bottom Audio Control Bar */}
      <AudioControlBar
        isSupported={speech.isSupported}
        isAiMode={speech.isAiMode}
        isPlaying={speech.isPlaying}
        isBuffering={speech.isBuffering}
        currentIndex={speech.currentIndex}
        totalSentences={sentences.length}
        currentChapterTitle={currentChapter?.title || book.title}
        hasPrevChapter={currentChapterIndex > 0}
        hasNextChapter={currentChapterIndex < chapters.length - 1}
        voiceURI={settings.voiceURI}
        activeVoiceLabel={speech.activeVoiceLabel}
        voices={speech.voices}
        selectedVoice={speech.selectedVoice}
        narrationTone={speech.narrationTone}
        previewingKey={speech.previewingKey}
        rate={settings.rate}
        pitch={settings.pitch}
        volume={settings.volume}
        sleepTimer={speech.sleepTimer}
        sleepRemainingSec={speech.sleepRemainingSec}
        error={speech.error}
        isQuotaError={speech.isQuotaError}
        ambient={ambient}
        onTogglePlay={speech.togglePlay}
        onPrevSentence={speech.prevSentence}
        onNextSentence={speech.nextSentence}
        onPrevChapter={handlePrevChapter}
        onNextChapter={handleNextChapter}
        onSeekSentence={handleSeekSentence}
        onChangeRate={(rate) => onUpdateSettings({ rate })}
        onChangePitch={(pitch) => onUpdateSettings({ pitch })}
        onChangeVolume={(volume) => onUpdateSettings({ volume })}
        onChangeVoice={(voiceURI) => onUpdateSettings({ voiceURI })}
        onChangeNarrationTone={speech.setNarrationTone}
        onPreviewGeminiVoice={(voiceId) => void speech.previewGeminiVoice(voiceId)}
        onPreviewBrowserVoice={(voice) => speech.previewBrowserVoice(voice)}
        onApplyGentleFreePreset={() => {
          onUpdateSettings({ voiceURI: '', rate: 0.95, pitch: 0.92 });
          onNotify('부드러운 무료 낭독 톤(0.95x · 차분한 음높이)을 적용했습니다.');
        }}
        onSwitchToFreeVoice={() => {
          onUpdateSettings({ voiceURI: '', rate: 0.95, pitch: 0.94 });
          onNotify('무료 무제한 음성으로 전환했습니다. 재생을 눌러 이어서 들으세요.');
        }}
        onChangeSleepTimer={speech.setSleepTimer}
      />
    </div>
  );
};
