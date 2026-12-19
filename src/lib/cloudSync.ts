import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  BookRecord,
  BookmarkItem,
  ReaderSettings,
} from '../types/ebook';

export const CLOUD_RAW_TEXT_LIMIT = 350_000;

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

function toEpochMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
}

export async function ensureCloudUserSettings(
  uid: string,
  fallbackSettings: ReaderSettings,
): Promise<ReaderSettings> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        theme:
          data.theme === 'sepia' || data.theme === 'dark' || data.theme === 'light'
            ? data.theme
            : fallbackSettings.theme,
        fontFamily:
          data.fontFamily === 'sans' || data.fontFamily === 'serif'
            ? data.fontFamily
            : fallbackSettings.fontFamily,
        fontSize: clamp(Number(data.fontSize ?? fallbackSettings.fontSize), 15, 26),
        lineHeight: clamp(Number(data.lineHeight ?? fallbackSettings.lineHeight), 1.5, 2.3),
        voiceURI: typeof data.voiceURI === 'string' ? data.voiceURI.slice(0, 200) : '',
        rate: clamp(Number(data.rate ?? fallbackSettings.rate), 0.5, 2.5),
        pitch: clamp(Number(data.pitch ?? fallbackSettings.pitch), 0.5, 1.5),
        volume: clamp(fallbackSettings.volume, 0, 1),
        autoScroll:
          typeof data.autoScroll === 'boolean'
            ? data.autoScroll
            : fallbackSettings.autoScroll,
      };
    }

    await setDoc(userRef, {
      ownerId: uid,
      theme: fallbackSettings.theme,
      fontFamily: fallbackSettings.fontFamily,
      fontSize: clamp(fallbackSettings.fontSize, 15, 26),
      lineHeight: clamp(fallbackSettings.lineHeight, 1.5, 2.3),
      voiceURI: fallbackSettings.voiceURI.slice(0, 200),
      rate: clamp(fallbackSettings.rate, 0.5, 2.5),
      pitch: clamp(fallbackSettings.pitch, 0.5, 1.5),
      autoScroll: Boolean(fallbackSettings.autoScroll),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return fallbackSettings;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function saveCloudUserSettings(
  uid: string,
  settings: ReaderSettings,
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    await updateDoc(userRef, {
      theme: settings.theme,
      fontFamily: settings.fontFamily,
      fontSize: clamp(settings.fontSize, 15, 26),
      lineHeight: clamp(settings.lineHeight, 1.5, 2.3),
      voiceURI: settings.voiceURI.slice(0, 200),
      rate: clamp(settings.rate, 0.5, 2.5),
      pitch: clamp(settings.pitch, 0.5, 1.5),
      autoScroll: Boolean(settings.autoScroll),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function fetchCloudBooks(uid: string): Promise<BookRecord[]> {
  const booksPath = `users/${uid}/books`;
  try {
    const q = query(
      collection(db, 'users', uid, 'books'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        title: String(data.title ?? '제목 없음'),
        author: String(data.author ?? ''),
        format: data.format === 'md' ? 'md' : 'txt',
        totalChars: Number(data.totalChars ?? 0),
        totalSentences: Number(data.totalSentences ?? 0),
        chapterCount: Number(data.chapterCount ?? 0),
        lastSentenceIndex: Number(data.lastSentenceIndex ?? 0),
        progressPercent: Number(data.progressPercent ?? 0),
        hasCloudContent: Boolean(data.hasCloudContent),
        rawText: typeof data.rawText === 'string' ? data.rawText : '',
        isSample: Boolean(data.isSample),
        createdAt: toEpochMs(data.createdAt),
        updatedAt: toEpochMs(data.updatedAt),
        lastReadAt: toEpochMs(data.lastReadAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, booksPath);
  }
}

export async function createCloudBook(
  uid: string,
  book: BookRecord,
): Promise<void> {
  const safeId = sanitizeId(book.id);
  const bookPath = `users/${uid}/books/${safeId}`;
  const bookRef = doc(db, 'users', uid, 'books', safeId);

  const canSyncContent = book.rawText.length <= CLOUD_RAW_TEXT_LIMIT;

  try {
    const existingSnap = await getDoc(bookRef);
    if (existingSnap.exists()) {
      return;
    }
    await setDoc(bookRef, {
      id: safeId,
      ownerId: uid,
      title: (book.title.trim() || '제목 없음').slice(0, 200),
      author: book.author.trim().slice(0, 120),
      format: book.format === 'md' ? 'md' : 'txt',
      totalChars: Math.round(clamp(book.totalChars, 0, 50_000_000)),
      totalSentences: Math.round(clamp(book.totalSentences, 0, 500_000)),
      chapterCount: Math.round(clamp(book.chapterCount, 0, 2_000)),
      lastSentenceIndex: Math.round(clamp(book.lastSentenceIndex, 0, 500_000)),
      progressPercent: Number(clamp(book.progressPercent, 0, 100).toFixed(1)),
      hasCloudContent: canSyncContent,
      rawText: canSyncContent ? book.rawText : '',
      isSample: Boolean(book.isSample),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastReadAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, bookPath);
  }
}

export async function updateCloudBookProgress(
  uid: string,
  bookId: string,
  lastSentenceIndex: number,
  progressPercent: number,
): Promise<void> {
  const safeId = sanitizeId(bookId);
  const bookPath = `users/${uid}/books/${safeId}`;
  const bookRef = doc(db, 'users', uid, 'books', safeId);
  try {
    await updateDoc(bookRef, {
      lastSentenceIndex: Math.round(clamp(lastSentenceIndex, 0, 500_000)),
      progressPercent: Number(clamp(progressPercent, 0, 100).toFixed(1)),
      lastReadAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, bookPath);
  }
}

export async function deleteCloudBook(uid: string, bookId: string): Promise<void> {
  const safeId = sanitizeId(bookId);
  const bookPath = `users/${uid}/books/${safeId}`;
  try {
    // Delete nested bookmarks first so no orphaned subcollection docs remain
    const bmQuery = query(
      collection(db, 'users', uid, 'books', safeId, 'bookmarks'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const bmSnap = await getDocs(bmQuery);
    await Promise.all(bmSnap.docs.map((d) => deleteDoc(d.ref)));

    await deleteDoc(doc(db, 'users', uid, 'books', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, bookPath);
  }
}

export async function fetchCloudBookmarks(
  uid: string,
  bookId: string,
): Promise<BookmarkItem[]> {
  const safeBookId = sanitizeId(bookId);
  const bmPath = `users/${uid}/books/${safeBookId}/bookmarks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'books', safeBookId, 'bookmarks'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        bookId: safeBookId,
        chapterTitle: String(data.chapterTitle ?? ''),
        sentenceIndex: Number(data.sentenceIndex ?? 0),
        excerpt: String(data.excerpt ?? ''),
        note: String(data.note ?? ''),
        createdAt: toEpochMs(data.createdAt),
        updatedAt: toEpochMs(data.updatedAt),
      };
    });
    items.sort((a, b) => b.createdAt - a.createdAt);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, bmPath);
  }
}

export async function createCloudBookmark(
  uid: string,
  bookmark: BookmarkItem,
): Promise<void> {
  const safeBookId = sanitizeId(bookmark.bookId);
  const safeBmId = sanitizeId(bookmark.id);
  const bmPath = `users/${uid}/books/${safeBookId}/bookmarks/${safeBmId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'books', safeBookId, 'bookmarks', safeBmId), {
      id: safeBmId,
      ownerId: uid,
      bookId: safeBookId,
      chapterTitle: bookmark.chapterTitle.slice(0, 160),
      sentenceIndex: Math.round(clamp(bookmark.sentenceIndex, 0, 500_000)),
      excerpt: (bookmark.excerpt.trim() || '...').slice(0, 400),
      note: bookmark.note.trim().slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, bmPath);
  }
}

export async function updateCloudBookmarkNote(
  uid: string,
  bookId: string,
  bookmarkId: string,
  note: string,
): Promise<void> {
  const safeBookId = sanitizeId(bookId);
  const safeBmId = sanitizeId(bookmarkId);
  const bmPath = `users/${uid}/books/${safeBookId}/bookmarks/${safeBmId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'books', safeBookId, 'bookmarks', safeBmId),
      {
        note: note.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, bmPath);
  }
}

export async function deleteCloudBookmark(
  uid: string,
  bookId: string,
  bookmarkId: string,
): Promise<void> {
  const safeBookId = sanitizeId(bookId);
  const safeBmId = sanitizeId(bookmarkId);
  const bmPath = `users/${uid}/books/${safeBookId}/bookmarks/${safeBmId}`;
  try {
    await deleteDoc(
      doc(db, 'users', uid, 'books', safeBookId, 'bookmarks', safeBmId),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, bmPath);
  }
}
