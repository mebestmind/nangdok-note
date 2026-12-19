import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import {
  deleteLocalBook,
  deleteLocalBookmark,
  getAllLocalBooks,
  getLocalBookContent,
  getLocalBookmarks,
  hasSeededSamples,
  loadLocalSettings,
  markSamplesSeeded,
  saveLocalBook,
  saveLocalBookmark,
  saveLocalSettings,
  updateLocalBookMeta,
} from './lib/localDb';
import {
  CLOUD_RAW_TEXT_LIMIT,
  createCloudBook,
  createCloudBookmark,
  deleteCloudBook,
  deleteCloudBookmark,
  ensureCloudUserSettings,
  fetchCloudBookmarks,
  fetchCloudBooks,
  saveCloudUserSettings,
  updateCloudBookProgress,
  updateCloudBookmarkNote,
} from './lib/cloudSync';
import {
  decodeTextBuffer,
  inferBookMetadata,
  parseBookText,
} from './lib/textParser';
import { getSampleBooks } from './data/sampleBooks';
import type {
  BookMeta,
  BookRecord,
  BookmarkItem,
  ReaderSettings,
} from './types/ebook';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { LibraryView } from './components/LibraryView';
import { ReaderView } from './components/ReaderView';
import { useAmbientAudio } from './hooks/useAmbientAudio';
import { IS_STATIC_DEPLOY } from './lib/deployMode';

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function AppContent() {
  const [books, setBooks] = useState<BookMeta[]>([]);
  const [booksLoading, setBooksLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<'library' | 'reader'>('library');
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [activeRawText, setActiveRawText] = useState<string>('');
  const [activeBookmarks, setActiveBookmarks] = useState<BookmarkItem[]>([]);
  const [autoStartPlayback, setAutoStartPlayback] = useState(false);

  const [settings, setSettings] = useState<ReaderSettings>(() =>
    loadLocalSettings(),
  );

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [isSpeechPlaying, setIsSpeechPlaying] = useState(false);

  const ambient = useAmbientAudio(isSpeechPlaying);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const progressSyncTimerRef = useRef<number | null>(null);
  const settingsSyncTimerRef = useRef<number | null>(null);
  const userRef = useRef<User | null>(null);

  userRef.current = user;

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  // Apply theme tokens and Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Startup Firestore connectivity test & Auth state listener
  useEffect(() => {
    if (IS_STATIC_DEPLOY) {
      // 배포판에는 로그인·클라우드 동기화가 없음
      setAuthLoading(false);
      return;
    }
    void testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  // Initial local library load + first-visit sample seeding
  useEffect(() => {
    let cancelled = false;
    async function initLibrary() {
      try {
        let localBooks = await getAllLocalBooks();
        if (localBooks.length === 0 && !hasSeededSamples()) {
          const samples = getSampleBooks();
          for (const sample of samples) {
            await saveLocalBook(sample);
          }
          markSamplesSeeded();
          localBooks = await getAllLocalBooks();
        }
        if (!cancelled) {
          setBooks(localBooks);
        }
      } catch (err) {
        console.error('Failed to load local library:', err);
      } finally {
        if (!cancelled) {
          setBooksLoading(false);
        }
      }
    }
    void initLibrary();
    return () => {
      cancelled = true;
    };
  }, []);

  // Bidirectional sync when a verified user signs in
  useEffect(() => {
    if (!user || !user.emailVerified) return;
    let cancelled = false;

    async function syncWithCloud(uid: string) {
      setSyncingCloud(true);
      try {
        // 1. Ensure /users/{uid} settings doc exists (Master Gate prerequisite)
        const remoteSettings = await ensureCloudUserSettings(
          uid,
          loadLocalSettings(),
        );
        if (!cancelled) {
          setSettings(remoteSettings);
          saveLocalSettings(remoteSettings);
        }

        // 2. Fetch cloud books & merge with local IndexedDB
        const [cloudBooks, localBooks] = await Promise.all([
          fetchCloudBooks(uid),
          getAllLocalBooks(),
        ]);

        const localMap = new Map(localBooks.map((b) => [b.id, b]));
        const cloudMap = new Map(cloudBooks.map((b) => [b.id, b]));
        const sampleCoverMap = new Map(
          getSampleBooks().map((s) => [s.id, s.coverImage]),
        );

        // Pull missing or newer progress from cloud into local
        for (const cb of cloudBooks) {
          const lb = localMap.get(cb.id);
          if (!lb) {
            if (cb.hasCloudContent && cb.rawText) {
              await saveLocalBook({
                ...cb,
                coverImage: sampleCoverMap.get(cb.id),
              });
            }
          } else if (cb.lastReadAt > lb.lastReadAt) {
            await updateLocalBookMeta(cb.id, {
              lastSentenceIndex: cb.lastSentenceIndex,
              progressPercent: cb.progressPercent,
              lastReadAt: cb.lastReadAt,
            });
          }
        }

        // Push local books not yet in cloud
        for (const lb of localBooks) {
          if (!cloudMap.has(lb.id)) {
            const rawText = (await getLocalBookContent(lb.id)) ?? '';
            if (rawText) {
              await createCloudBook(uid, { ...lb, rawText });
            }
          }
        }

        const refreshed = await getAllLocalBooks();
        if (!cancelled) {
          setBooks(refreshed);
        }
      } catch (err) {
        console.error('Cloud sync failed:', err);
      } finally {
        if (!cancelled) {
          setSyncingCloud(false);
        }
      }
    }

    void syncWithCloud(user.uid);
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleUpdateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveLocalSettings(next);

      const currentUser = userRef.current;
      if (currentUser && currentUser.emailVerified) {
        if (settingsSyncTimerRef.current) {
          window.clearTimeout(settingsSyncTimerRef.current);
        }
        settingsSyncTimerRef.current = window.setTimeout(() => {
          void saveCloudUserSettings(currentUser.uid, next).catch((e) =>
            console.error('Failed to sync settings:', e),
          );
        }, 1200);
      }
      return next;
    });
  }, []);

  const handleSignIn = useCallback(async () => {
    try {
      const signedUser = await signInWithGoogle();
      notify(`${signedUser.displayName || '계정'}으로 로그인되어 서재를 동기화합니다.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        notify('로그인에 실패했습니다. 팝업 차단 설정을 확인해 주세요.');
      }
    }
  }, [notify]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutUser();
      notify('로그아웃되었습니다. 로컬 서재는 계속 이용할 수 있습니다.');
    } catch {
      notify('로그아웃 중 오류가 발생했습니다.');
    }
  }, [notify]);

  const handleOpenBook = useCallback(
    async (bookId: string, autoPlay = false) => {
      try {
        const rawText = await getLocalBookContent(bookId);
        if (!rawText) {
          notify('이 기기에 저장된 본문 파일을 찾을 수 없습니다.');
          return;
        }
        const now = Date.now();
        await updateLocalBookMeta(bookId, { lastReadAt: now });
        setBooks((prev) =>
          prev.map((b) => (b.id === bookId ? { ...b, lastReadAt: now } : b)),
        );

        let localBms = await getLocalBookmarks(bookId);
        const currentUser = userRef.current;
        if (currentUser && currentUser.emailVerified) {
          try {
            const cloudBms = await fetchCloudBookmarks(currentUser.uid, bookId);
            const merged = new Map<string, BookmarkItem>();
            for (const bm of localBms) merged.set(bm.id, bm);
            for (const bm of cloudBms) {
              merged.set(bm.id, bm);
              await saveLocalBookmark(bm);
            }
            localBms = Array.from(merged.values()).sort(
              (a, b) => b.createdAt - a.createdAt,
            );
          } catch (err) {
            console.error('Failed to fetch cloud bookmarks:', err);
          }
        }

        setActiveRawText(rawText);
        setActiveBookId(bookId);
        setActiveBookmarks(localBms);
        setAutoStartPlayback(autoPlay);
        setActiveView('reader');
      } catch (err) {
        console.error('Failed to open book:', err);
        notify('전자책을 여는 중 오류가 발생했습니다.');
      }
    },
    [notify],
  );

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setUploading(true);
      setUploadError(null);
      let firstAddedId: string | null = null;
      let addedCount = 0;

      try {
        for (const file of files) {
          const lower = file.name.toLowerCase();
          if (
            !lower.endsWith('.txt') &&
            !lower.endsWith('.md') &&
            !lower.endsWith('.markdown')
          ) {
            setUploadError('TXT(.txt) 또는 마크다운(.md) 파일만 불러올 수 있습니다.');
            continue;
          }

          if (file.size === 0) {
            setUploadError(`'${file.name}' 파일이 비어 있습니다.`);
            continue;
          }

          const buffer = await file.arrayBuffer();
          const rawText = decodeTextBuffer(buffer).trim();
          if (!rawText) {
            setUploadError(`'${file.name}' 파일에 읽을 텍스트가 없습니다.`);
            continue;
          }

          const { title, author, format } = inferBookMetadata(file.name, rawText);
          const parsed = parseBookText(rawText, format, title);

          if (parsed.sentences.length === 0) {
            setUploadError(`'${file.name}' 파일에서 문장을 추출할 수 없습니다.`);
            continue;
          }

          const now = Date.now();
          const id = generateSafeId('book');
          const record: BookRecord = {
            id,
            title,
            author,
            format,
            totalChars: rawText.length,
            totalSentences: parsed.sentences.length,
            chapterCount: parsed.chapters.length,
            lastSentenceIndex: 0,
            progressPercent: 0,
            hasCloudContent: rawText.length <= CLOUD_RAW_TEXT_LIMIT,
            isSample: false,
            rawText,
            createdAt: now,
            updatedAt: now,
            lastReadAt: now,
          };

          await saveLocalBook(record);
          addedCount += 1;
          if (!firstAddedId) firstAddedId = id;

          const currentUser = userRef.current;
          if (currentUser && currentUser.emailVerified) {
            void ensureCloudUserSettings(currentUser.uid, loadLocalSettings())
              .then(() => createCloudBook(currentUser.uid, record))
              .catch((e) => console.error('Cloud book sync failed:', e));
          }
        }

        const refreshed = await getAllLocalBooks();
        setBooks(refreshed);

        if (addedCount === 1 && firstAddedId) {
          notify('서재에 새 전자책을 저장했습니다.');
          await handleOpenBook(firstAddedId, false);
        } else if (addedCount > 1) {
          notify(`${addedCount}권의 전자책을 서재에 저장했습니다.`);
        }
      } catch (err) {
        console.error('Upload failed:', err);
        setUploadError('파일을 읽는 중 오류가 발생했습니다. 다른 파일로 시도해 주세요.');
      } finally {
        setUploading(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [handleOpenBook, notify],
  );

  const handleDeleteBook = useCallback(
    async (bookId: string) => {
      try {
        await deleteLocalBook(bookId);
        setBooks((prev) => prev.filter((b) => b.id !== bookId));
        if (activeBookId === bookId) {
          setActiveBookId(null);
          setActiveRawText('');
          setActiveBookmarks([]);
          setActiveView('library');
        }
        const currentUser = userRef.current;
        if (currentUser && currentUser.emailVerified) {
          void deleteCloudBook(currentUser.uid, bookId).catch((e) =>
            console.error('Cloud delete failed:', e),
          );
        }
        notify('서재에서 도서를 삭제했습니다.');
      } catch (err) {
        console.error('Delete failed:', err);
        notify('도서 삭제 중 오류가 발생했습니다.');
      }
    },
    [activeBookId, notify],
  );

  const handleProgressChange = useCallback(
    (bookId: string, sentenceIndex: number, progressPercent: number) => {
      const now = Date.now();
      setBooks((prev) =>
        prev.map((b) =>
          b.id === bookId
            ? {
                ...b,
                lastSentenceIndex: sentenceIndex,
                progressPercent,
                lastReadAt: now,
                updatedAt: now,
              }
            : b,
        ),
      );

      if (progressSyncTimerRef.current) {
        window.clearTimeout(progressSyncTimerRef.current);
      }
      progressSyncTimerRef.current = window.setTimeout(() => {
        void updateLocalBookMeta(bookId, {
          lastSentenceIndex: sentenceIndex,
          progressPercent,
          lastReadAt: now,
          updatedAt: now,
        });

        const currentUser = userRef.current;
        if (currentUser && currentUser.emailVerified) {
          void updateCloudBookProgress(
            currentUser.uid,
            bookId,
            sentenceIndex,
            progressPercent,
          ).catch((e) => console.error('Cloud progress sync failed:', e));
        }
      }, 1500);
    },
    [],
  );

  const handleAddBookmark = useCallback(
    async (
      chapterTitle: string,
      sentenceIndex: number,
      excerpt: string,
      note: string,
    ) => {
      if (!activeBookId) return;
      const now = Date.now();
      const item: BookmarkItem = {
        id: generateSafeId('bm'),
        bookId: activeBookId,
        chapterTitle: chapterTitle.slice(0, 160),
        sentenceIndex,
        excerpt: excerpt.slice(0, 400),
        note: note.slice(0, 300),
        createdAt: now,
        updatedAt: now,
      };
      await saveLocalBookmark(item);
      setActiveBookmarks((prev) => [item, ...prev]);
      notify('현재 문장을 책갈피에 저장했습니다.');

      const currentUser = userRef.current;
      if (currentUser && currentUser.emailVerified) {
        void createCloudBookmark(currentUser.uid, item).catch((e) =>
          console.error('Cloud bookmark sync failed:', e),
        );
      }
    },
    [activeBookId, notify],
  );

  const handleUpdateBookmarkNote = useCallback(
    async (bookmarkId: string, note: string) => {
      if (!activeBookId) return;
      const now = Date.now();
      const target = activeBookmarks.find((b) => b.id === bookmarkId);
      if (!target) return;

      const updated: BookmarkItem = {
        ...target,
        note: note.slice(0, 300),
        updatedAt: now,
      };
      await saveLocalBookmark(updated);
      setActiveBookmarks((prev) =>
        prev.map((b) => (b.id === bookmarkId ? updated : b)),
      );

      const currentUser = userRef.current;
      if (currentUser && currentUser.emailVerified) {
        void updateCloudBookmarkNote(
          currentUser.uid,
          activeBookId,
          bookmarkId,
          updated.note,
        ).catch((e) => console.error('Cloud bookmark note sync failed:', e));
      }
    },
    [activeBookId, activeBookmarks],
  );

  const handleDeleteBookmark = useCallback(
    async (bookmarkId: string) => {
      if (!activeBookId) return;
      await deleteLocalBookmark(bookmarkId);
      setActiveBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));

      const currentUser = userRef.current;
      if (currentUser && currentUser.emailVerified) {
        void deleteCloudBookmark(
          currentUser.uid,
          activeBookId,
          bookmarkId,
        ).catch((e) => console.error('Cloud bookmark delete failed:', e));
      }
    },
    [activeBookId],
  );

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? null,
    [books, activeBookId],
  );

  const parsedActiveBook = useMemo(() => {
    if (!activeBook || !activeRawText) return null;
    return parseBookText(activeRawText, activeBook.format, activeBook.title);
  }, [activeBook, activeRawText]);

  const triggerFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Hidden Global TXT / MD File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.md,.markdown,text/plain,text/markdown"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleUploadFiles(e.target.files);
          }
        }}
      />

      <TopBar
        activeView={activeView}
        hasActiveBook={Boolean(activeBook && parsedActiveBook)}
        user={user}
        authLoading={authLoading}
        onNavigateLibrary={() => setActiveView('library')}
        onNavigateReader={() => {
          if (activeBook && parsedActiveBook) setActiveView('reader');
        }}
        onRequestUpload={triggerFilePicker}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      {activeView === 'reader' && activeBook && parsedActiveBook ? (
        <ReaderView
          key={activeBook.id}
          book={activeBook}
          parsed={parsedActiveBook}
          bookmarks={activeBookmarks}
          settings={settings}
          ambient={ambient}
          autoStartPlayback={autoStartPlayback}
          onAutoStartConsumed={() => setAutoStartPlayback(false)}
          onSpeechPlayingChange={setIsSpeechPlaying}
          onUpdateSettings={handleUpdateSettings}
          onProgressChange={handleProgressChange}
          onAddBookmark={(ch, idx, excerpt, note) =>
            void handleAddBookmark(ch, idx, excerpt, note)
          }
          onUpdateBookmarkNote={(id, note) =>
            void handleUpdateBookmarkNote(id, note)
          }
          onDeleteBookmark={(id) => void handleDeleteBookmark(id)}
          onBackToLibrary={() => setActiveView('library')}
          onNotify={notify}
        />
      ) : (
        <LibraryView
          books={books}
          loading={booksLoading}
          uploading={uploading}
          uploadError={uploadError}
          theme={settings.theme}
          rate={settings.rate}
          user={user}
          syncingCloud={syncingCloud}
          ambient={ambient}
          onChangeTheme={(theme) => handleUpdateSettings({ theme })}
          onOpenBook={(bookId, autoPlay) => void handleOpenBook(bookId, autoPlay)}
          onUploadFiles={(files) => void handleUploadFiles(files)}
          onDeleteBook={(bookId) => void handleDeleteBook(bookId)}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onRequestUpload={triggerFilePicker}
        />
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg border text-xs font-medium shadow-lg whitespace-nowrap"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
