import React, { useState } from 'react';
import { Bookmark, Check, List, Plus, Trash2, X } from 'lucide-react';
import type { BookmarkItem, ChapterItem } from '../types/ebook';

interface ReaderSidebarProps {
  isOpen: boolean;
  activeTab: 'toc' | 'bookmarks';
  chapters: ChapterItem[];
  currentChapterIndex: number;
  bookmarks: BookmarkItem[];
  currentSentenceExcerpt: string;
  onChangeTab: (tab: 'toc' | 'bookmarks') => void;
  onClose: () => void;
  onSelectChapter: (chapter: ChapterItem) => void;
  onSelectBookmark: (bookmark: BookmarkItem) => void;
  onAddBookmark: (note: string) => void;
  onUpdateBookmarkNote: (bookmarkId: string, note: string) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
}

export const ReaderSidebar: React.FC<ReaderSidebarProps> = ({
  isOpen,
  activeTab,
  chapters,
  currentChapterIndex,
  bookmarks,
  currentSentenceExcerpt,
  onChangeTab,
  onClose,
  onSelectChapter,
  onSelectBookmark,
  onAddBookmark,
  onUpdateBookmarkNote,
  onDeleteBookmark,
}) => {
  const [newNote, setNewNote] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState('');

  if (!isOpen) return null;

  const handleSaveNewBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    onAddBookmark(newNote.trim());
    setNewNote('');
    setShowAddForm(false);
  };

  const handleSaveEdit = (bookmarkId: string) => {
    onUpdateBookmarkNote(bookmarkId, editingNote.trim());
    setEditingId(null);
    setEditingNote('');
  };

  return (
    <>
      {/* Mobile backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        aria-hidden="true"
      />

      <aside
        aria-label="목차 및 책갈피"
        className="fixed top-0 left-0 bottom-0 z-50 w-80 max-w-[85vw] lg:sticky lg:top-16 lg:z-10 lg:h-[calc(100vh-4rem)] lg:w-72 xl:w-80 border-r flex flex-col shrink-0"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        {/* Header & Tab Switch */}
        <div
          className="px-4 py-3.5 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div
            className="inline-flex items-center p-0.5 rounded-lg border flex-1"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
            }}
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'toc'}
              onClick={() => onChangeTab('toc')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  activeTab === 'toc' ? 'var(--bg-elevated)' : 'transparent',
                color:
                  activeTab === 'toc'
                    ? 'var(--text-primary)'
                    : 'var(--text-muted)',
              }}
            >
              <List className="w-3.5 h-3.5" />
              <span>목차</span>
              <span className="font-numeric opacity-75">{chapters.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'bookmarks'}
              onClick={() => onChangeTab('bookmarks')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  activeTab === 'bookmarks'
                    ? 'var(--bg-elevated)'
                    : 'transparent',
                color:
                  activeTab === 'bookmarks'
                    ? 'var(--text-primary)'
                    : 'var(--text-muted)',
              }}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>책갈피</span>
              <span className="font-numeric opacity-75">{bookmarks.length}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="패널 닫기"
            className="p-2 rounded-lg transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Panel Body */}
        <div className="flex-1 overflow-y-auto px-3 py-4 pb-28 space-y-1">
          {activeTab === 'toc' ? (
            chapters.length === 0 ? (
              <p
                className="text-xs px-3 py-6 text-center"
                style={{ color: 'var(--text-muted)' }}
              >
                인식된 챕터가 없습니다.
              </p>
            ) : (
              chapters.map((chapter, idx) => {
                const isCurrent = idx === currentChapterIndex;
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    onClick={() => onSelectChapter(chapter)}
                    className="w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-baseline gap-2.5 cursor-pointer"
                    style={{
                      backgroundColor: isCurrent
                        ? 'var(--accent-soft)'
                        : 'transparent',
                      color: isCurrent
                        ? 'var(--accent)'
                        : 'var(--text-primary)',
                    }}
                  >
                    <span
                      className="text-[11px] font-numeric shrink-0 opacity-70"
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`text-sm leading-snug line-clamp-2 ${
                        isCurrent ? 'font-semibold' : 'font-normal'
                      }`}
                    >
                      {chapter.title}
                    </span>
                  </button>
                );
              })
            )
          ) : (
            <div className="space-y-3">
              {/* Quick Add Bookmark with optional note */}
              {showAddForm ? (
                <form
                  onSubmit={handleSaveNewBookmark}
                  className="p-3 rounded-lg border space-y-2.5"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  <p
                    className="text-xs line-clamp-2 font-editorial leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    “{currentSentenceExcerpt}”
                  </p>
                  <input
                    type="text"
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value.slice(0, 300))}
                    placeholder="짧은 메모 (선택 사항)"
                    autoFocus
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddForm(false);
                        setNewNote('');
                      }}
                      className="px-2.5 py-1 text-xs cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      취소
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 rounded-md text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      저장
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAddForm(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>현재 문장 책갈피 남기기</span>
                </button>
              )}

              {bookmarks.length === 0 ? (
                <div className="px-3 py-8 text-center space-y-1.5">
                  <p
                    className="text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    저장된 책갈피가 없습니다
                  </p>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    마음에 드는 문장을 만나면 상단 책갈피 버튼 또는 B 키로 저장해 두세요.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {bookmarks.map((bm) => {
                    const isEditing = editingId === bm.id;
                    return (
                      <div
                        key={bm.id}
                        className="p-3 rounded-lg border space-y-2"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-hairline)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectBookmark(bm)}
                          className="w-full text-left space-y-1.5 cursor-pointer group"
                        >
                          <div
                            className="flex items-center justify-between gap-2 text-[11px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span className="truncate">{bm.chapterTitle || '본문'}</span>
                            <span className="font-numeric shrink-0">
                              #{bm.sentenceIndex + 1}
                            </span>
                          </div>
                          <p
                            className="text-xs font-editorial leading-relaxed line-clamp-3 group-hover:underline underline-offset-2"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            “{bm.excerpt}”
                          </p>
                        </button>

                        {isEditing ? (
                          <div className="flex items-center gap-1.5 pt-1">
                            <input
                              type="text"
                              value={editingNote}
                              onChange={(e) =>
                                setEditingNote(e.target.value.slice(0, 300))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveEdit(bm.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              placeholder="메모 입력"
                              autoFocus
                              className="flex-1 px-2 py-1 text-xs rounded border focus:outline-none"
                              style={{
                                backgroundColor: 'var(--bg-canvas)',
                                borderColor: 'var(--border-strong)',
                                color: 'var(--text-primary)',
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(bm.id)}
                              aria-label="메모 저장"
                              className="p-1.5 rounded cursor-pointer"
                              style={{
                                backgroundColor: 'var(--accent)',
                                color: 'var(--accent-contrast)',
                              }}
                            >
                              <Check className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div
                            className="flex items-center justify-between gap-2 pt-1.5 border-t text-[11px]"
                            style={{ borderColor: 'var(--border-hairline)' }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(bm.id);
                                setEditingNote(bm.note);
                              }}
                              className="text-left truncate cursor-pointer hover:underline"
                              style={{
                                color: bm.note
                                  ? 'var(--text-secondary)'
                                  : 'var(--text-muted)',
                              }}
                            >
                              {bm.note || '메모 추가...'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteBookmark(bm.id)}
                              aria-label="책갈피 삭제"
                              className="p-1 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
