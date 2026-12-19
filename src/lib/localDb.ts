import type { BookMeta, BookRecord, BookmarkItem, ReaderSettings } from '../types/ebook';
import { DEFAULT_READER_SETTINGS } from '../types/ebook';

const DB_NAME = 'nangdok_library_db';
const DB_VERSION = 2;
const STORE_BOOKS = 'books';
const STORE_CONTENTS = 'contents';
const STORE_BOOKMARKS = 'bookmarks';
const STORE_TTS_CACHE = 'tts_audio_cache';
const SETTINGS_KEY = 'nangdok_reader_settings_v1';
const SEEDED_FLAG_KEY = 'nangdok_samples_seeded_v1';
const KORE_MIGRATION_KEY = 'nangdok_kore_free_default_v1';
const MAX_LOCAL_TTS_CACHE_ITEMS = 40;

interface ContentEntry {
  id: string;
  rawText: string;
}

interface TtsCacheEntry {
  key: string;
  blob: Blob;
  lastUsedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CONTENTS)) {
        db.createObjectStore(STORE_CONTENTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BOOKMARKS)) {
        const bmStore = db.createObjectStore(STORE_BOOKMARKS, { keyPath: 'id' });
        bmStore.createIndex('by_bookId', 'bookId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_TTS_CACHE)) {
        const ttsStore = db.createObjectStore(STORE_TTS_CACHE, { keyPath: 'key' });
        ttsStore.createIndex('by_lastUsedAt', 'lastUsedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getAllLocalBooks(): Promise<BookMeta[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readonly');
    const req = tx.objectStore(STORE_BOOKS).getAll();
    req.onsuccess = () => {
      const list = (req.result as BookMeta[]) || [];
      list.sort((a, b) => b.lastReadAt - a.lastReadAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getLocalBookContent(bookId: string): Promise<string | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CONTENTS, 'readonly');
    const req = tx.objectStore(STORE_CONTENTS).get(bookId);
    req.onsuccess = () => {
      const entry = req.result as ContentEntry | undefined;
      resolve(entry ? entry.rawText : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalBook(book: BookRecord): Promise<void> {
  const db = await openDatabase();
  const { rawText, ...meta } = book;
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_BOOKS, STORE_CONTENTS], 'readwrite');
    tx.objectStore(STORE_BOOKS).put(meta);
    if (rawText) {
      tx.objectStore(STORE_CONTENTS).put({ id: book.id, rawText });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateLocalBookMeta(
  bookId: string,
  patch: Partial<BookMeta>,
): Promise<BookMeta | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    const store = tx.objectStore(STORE_BOOKS);
    const getReq = store.get(bookId);
    getReq.onsuccess = () => {
      const existing = getReq.result as BookMeta | undefined;
      if (!existing) {
        resolve(null);
        return;
      }
      const updated: BookMeta = { ...existing, ...patch };
      store.put(updated);
      tx.oncomplete = () => resolve(updated);
    };
    getReq.onerror = () => reject(getReq.error);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalBook(bookId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [STORE_BOOKS, STORE_CONTENTS, STORE_BOOKMARKS],
      'readwrite',
    );
    tx.objectStore(STORE_BOOKS).delete(bookId);
    tx.objectStore(STORE_CONTENTS).delete(bookId);

    const bmStore = tx.objectStore(STORE_BOOKMARKS);
    const index = bmStore.index('by_bookId');
    const cursorReq = index.openCursor(IDBKeyRange.only(bookId));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalBookmarks(bookId: string): Promise<BookmarkItem[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKMARKS, 'readonly');
    const index = tx.objectStore(STORE_BOOKMARKS).index('by_bookId');
    const req = index.getAll(IDBKeyRange.only(bookId));
    req.onsuccess = () => {
      const items = (req.result as BookmarkItem[]) || [];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalBookmark(bookmark: BookmarkItem): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKMARKS, 'readwrite');
    tx.objectStore(STORE_BOOKMARKS).put(bookmark);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalBookmark(bookmarkId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKMARKS, 'readwrite');
    tx.objectStore(STORE_BOOKMARKS).delete(bookmarkId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedTtsAudioBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_TTS_CACHE, 'readwrite');
      const store = tx.objectStore(STORE_TTS_CACHE);
      const req = store.get(key);
      req.onsuccess = () => {
        const entry = req.result as TtsCacheEntry | undefined;
        if (!entry || !(entry.blob instanceof Blob)) {
          resolve(null);
          return;
        }
        // Touch recency for LRU retention
        try {
          store.put({ ...entry, lastUsedAt: Date.now() });
        } catch {
          // Ignore touch error
        }
        resolve(entry.blob);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveCachedTtsAudioBlob(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_TTS_CACHE, 'readwrite');
      const store = tx.objectStore(STORE_TTS_CACHE);
      store.put({ key, blob, lastUsedAt: Date.now() } as TtsCacheEntry);

      // Trim oldest entries if over max cap
      const countReq = store.count();
      countReq.onsuccess = () => {
        const excess = (countReq.result || 0) - MAX_LOCAL_TTS_CACHE_ITEMS;
        if (excess > 0) {
          const idx = store.index('by_lastUsedAt');
          let deleted = 0;
          const cursorReq = idx.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (cursor && deleted < excess) {
              cursor.delete();
              deleted += 1;
              cursor.continue();
            }
          };
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage quota errors for audio cache
  }
}

export function loadLocalSettings(): ReaderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const hasMigratedKore = localStorage.getItem(KORE_MIGRATION_KEY) === 'true';

    if (!raw) {
      if (!hasMigratedKore) {
        try {
          localStorage.setItem(KORE_MIGRATION_KEY, 'true');
        } catch {
          // Ignore
        }
      }
      return { ...DEFAULT_READER_SETTINGS };
    }

    const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
    let voiceURI =
      typeof parsed.voiceURI === 'string'
        ? parsed.voiceURI.slice(0, 200)
        : DEFAULT_READER_SETTINGS.voiceURI;

    // One-time activation so users requesting Kore immediately get Kore free-saver mode
    if (!hasMigratedKore) {
      voiceURI = 'gemini:Kore';
      try {
        localStorage.setItem(KORE_MIGRATION_KEY, 'true');
        localStorage.setItem(
          SETTINGS_KEY,
          JSON.stringify({ ...parsed, voiceURI: 'gemini:Kore' }),
        );
      } catch {
        // Ignore
      }
    }

    return {
      theme:
        parsed.theme === 'sepia' || parsed.theme === 'dark' || parsed.theme === 'light'
          ? parsed.theme
          : DEFAULT_READER_SETTINGS.theme,
      fontFamily:
        parsed.fontFamily === 'sans' || parsed.fontFamily === 'serif'
          ? parsed.fontFamily
          : DEFAULT_READER_SETTINGS.fontFamily,
      fontSize: clamp(Number(parsed.fontSize ?? DEFAULT_READER_SETTINGS.fontSize), 15, 26),
      lineHeight: clamp(Number(parsed.lineHeight ?? DEFAULT_READER_SETTINGS.lineHeight), 1.5, 2.3),
      voiceURI,
      rate: clamp(Number(parsed.rate ?? DEFAULT_READER_SETTINGS.rate), 0.5, 2.5),
      pitch: clamp(Number(parsed.pitch ?? DEFAULT_READER_SETTINGS.pitch), 0.5, 1.5),
      volume: clamp(Number(parsed.volume ?? DEFAULT_READER_SETTINGS.volume), 0, 1),
      autoScroll:
        typeof parsed.autoScroll === 'boolean'
          ? parsed.autoScroll
          : DEFAULT_READER_SETTINGS.autoScroll,
    };
  } catch {
    return { ...DEFAULT_READER_SETTINGS };
  }
}

export function saveLocalSettings(settings: ReaderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors for settings
  }
}

export function hasSeededSamples(): boolean {
  try {
    return localStorage.getItem(SEEDED_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markSamplesSeeded(): void {
  try {
    localStorage.setItem(SEEDED_FLAG_KEY, 'true');
  } catch {
    // Ignore
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
