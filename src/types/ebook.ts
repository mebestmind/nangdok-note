export type ThemeMode = 'light' | 'sepia' | 'dark';
export type FontFamilyMode = 'serif' | 'sans';
export type BookFormat = 'txt' | 'md';

export interface ReaderSettings {
  theme: ThemeMode;
  fontFamily: FontFamilyMode;
  fontSize: number; // 15..26
  lineHeight: number; // 1.5..2.3
  voiceURI: string;
  rate: number; // 0.5..2.5
  pitch: number; // 0.5..1.5
  volume: number; // 0..1
  autoScroll: boolean;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'light',
  fontFamily: 'serif',
  fontSize: 18,
  lineHeight: 1.9,
  voiceURI: 'gemini:Kore',
  rate: 0.98,
  pitch: 1.0,
  volume: 1.0,
  autoScroll: true,
};

export interface SentenceItem {
  index: number;
  paragraphIndex: number;
  chapterIndex: number;
  text: string;
  isHeading: boolean;
  headingLevel: number; // 0 for normal prose, 1..3 for headings
}

export interface ChapterItem {
  id: string;
  index: number;
  title: string;
  startSentenceIndex: number;
  endSentenceIndex: number;
  level: number;
}

export interface BookMeta {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  totalChars: number;
  totalSentences: number;
  chapterCount: number;
  lastSentenceIndex: number;
  progressPercent: number;
  hasCloudContent: boolean;
  isSample: boolean;
  coverImage?: string;
  createdAt: number; // epoch ms for local sorting
  updatedAt: number;
  lastReadAt: number;
}

export interface BookRecord extends BookMeta {
  rawText: string;
}

export interface ParsedBook {
  sentences: SentenceItem[];
  chapters: ChapterItem[];
  paragraphs: SentenceItem[][];
}

export interface BookmarkItem {
  id: string;
  bookId: string;
  chapterTitle: string;
  sentenceIndex: number;
  excerpt: string;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export type SleepTimerOption =
  | { type: 'off' }
  | { type: 'minutes'; minutes: number }
  | { type: 'end_of_chapter' };
