import type {
  BookFormat,
  ChapterItem,
  ParsedBook,
  SentenceItem,
} from '../types/ebook';

/**
 * Decodes an uploaded .txt or .md ArrayBuffer into a string,
 * automatically detecting UTF-8 vs Korean legacy EUC-KR / CP949 encodings.
 */
export function decodeTextBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);

  // Check UTF-8 BOM
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }

  // Check UTF-16 LE / BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }

  // Try strict UTF-8 first
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Fallback to EUC-KR (widely used for older Korean TXT e-books)
    try {
      return new TextDecoder('euc-kr').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

const CHAPTER_PATTERNS: RegExp[] = [
  /^제\s*\d+\s*[장화편부절권](?:\s*[:.\-·]?\s*.*)?$/,
  /^\d+\s*[장화편부](?:\s*[:.\-·]\s*.*|\s+.*)?$/,
  /^(?:프롤로그|에필로그|서문|머리말|들어가며|마치며|작가의\s*말|해설)(?:\s*[:.\-·]\s*.*)?$/i,
  /^(?:chapter|part|book|prologue|epilogue|act|scene)\s*(?:\d+|[IVXLCDM]+)?(?:\s*[:.\-·]\s*.*)?$/i,
  /^(?:0?\d{1,2})\.\s+\S.{1,60}$/,
  /^\[[^\]]{1,45}\]$/,
];

function detectHeading(
  line: string,
  format: BookFormat,
): { isHeading: boolean; level: number; cleanText: string } {
  const trimmed = line.trim();
  if (!trimmed) {
    return { isHeading: false, level: 0, cleanText: '' };
  }

  // Markdown ATX headings (#, ##, ###)
  const mdHeading = trimmed.match(/^(#{1,3})\s+(.+)$/);
  if (mdHeading) {
    const level = mdHeading[1].length;
    const cleanText = stripInlineMarkdown(mdHeading[2].trim());
    return { isHeading: true, level, cleanText };
  }

  // Chapter heuristic for TXT (and plain lines in MD)
  if (trimmed.length <= 70 && !/[.?!。]$/.test(trimmed)) {
    for (const pattern of CHAPTER_PATTERNS) {
      if (pattern.test(trimmed)) {
        return {
          isHeading: true,
          level: 2,
          cleanText: format === 'md' ? stripInlineMarkdown(trimmed) : trimmed,
        };
      }
    }
  }

  return {
    isHeading: false,
    level: 0,
    cleanText: format === 'md' ? stripInlineMarkdown(trimmed) : trimmed,
  };
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/^>\s?/, '')
    .replace(/^[-*+]\s+/, '• ')
    .trim();
}

/**
 * Splits a paragraph into natural sentences for smooth TTS playback and highlighting.
 * Uses Intl.Segmenter('ko') when available, with careful fallback for long sentences.
 */
export function splitIntoSentences(paragraph: string): string[] {
  const normalized = paragraph.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  let rawSegments: string[] = [];

  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('ko', { granularity: 'sentence' });
    for (const seg of segmenter.segment(normalized)) {
      const part = seg.segment.trim();
      if (part) rawSegments.push(part);
    }
  } else {
    rawSegments = normalized
      .split(/(?<=[.!?。？！…"”’])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  // Merge tiny stray punctuation/quote fragments into previous sentence
  const merged: string[] = [];
  for (const seg of rawSegments) {
    if (
      merged.length > 0 &&
      (seg.length <= 2 || /^["”’')\].,!?…]+$/.test(seg))
    ) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${seg}`;
    } else {
      merged.push(seg);
    }
  }

  // Guard against extremely long single sentences (> 260 chars) so Chrome Web Speech doesn't stall
  const finalSentences: string[] = [];
  for (const sentence of merged) {
    if (sentence.length <= 260) {
      finalSentences.push(sentence);
      continue;
    }
    const subParts = sentence.split(/(?<=[,;:\-—·])\s+/);
    let buffer = '';
    for (const part of subParts) {
      if (buffer.length + part.length + 1 <= 220) {
        buffer = buffer ? `${buffer} ${part}` : part;
      } else {
        if (buffer) finalSentences.push(buffer);
        buffer = part;
      }
    }
    if (buffer) finalSentences.push(buffer);
  }

  return finalSentences;
}

/**
 * Parses raw TXT or MD text into structured paragraphs, sentences, and chapters.
 */
export function parseBookText(
  rawText: string,
  format: BookFormat,
  fallbackTitle = '본문',
): ParsedBook {
  const unified = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = unified.split('\n');

  interface RawBlock {
    text: string;
    isHeading: boolean;
    headingLevel: number;
  }

  const blocks: RawBlock[] = [];
  let paragraphLines: string[] = [];
  let inCodeFence = false;

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const joined = paragraphLines.join(' ').trim();
    if (joined) {
      blocks.push({
        text: format === 'md' ? stripInlineMarkdown(joined) : joined,
        isHeading: false,
        headingLevel: 0,
      });
    }
    paragraphLines = [];
  };

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    if (format === 'md' && /^```/.test(trimmed)) {
      flushParagraph();
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) {
      if (trimmed) {
        blocks.push({ text: trimmed, isHeading: false, headingLevel: 0 });
      }
      continue;
    }

    // Ignore pure horizontal rules
    if (/^[-*_─━═]{3,}$/.test(trimmed)) {
      flushParagraph();
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    const headingCheck = detectHeading(trimmed, format);
    if (headingCheck.isHeading) {
      flushParagraph();
      if (headingCheck.cleanText) {
        blocks.push({
          text: headingCheck.cleanText,
          isHeading: true,
          headingLevel: headingCheck.level,
        });
      }
    } else {
      // Preserve intentional short lines (e.g., poetry / dialogue starting with quotes)
      const isDialogueOrVerse =
        paragraphLines.length > 0 &&
        (/^["'“‘「『\-—]/.test(trimmed) ||
          (trimmed.length < 36 &&
            paragraphLines[paragraphLines.length - 1].length < 36));
      if (isDialogueOrVerse) {
        flushParagraph();
      }
      paragraphLines.push(trimmed);
    }
  }
  flushParagraph();

  const sentences: SentenceItem[] = [];
  const paragraphs: SentenceItem[][] = [];
  const explicitChapters: {
    title: string;
    startSentenceIndex: number;
    level: number;
  }[] = [];

  let sentenceIdx = 0;

  blocks.forEach((block, pIdx) => {
    if (block.isHeading) {
      explicitChapters.push({
        title: block.text,
        startSentenceIndex: sentenceIdx,
        level: block.headingLevel,
      });
      const item: SentenceItem = {
        index: sentenceIdx,
        paragraphIndex: pIdx,
        chapterIndex: Math.max(0, explicitChapters.length - 1),
        text: block.text,
        isHeading: true,
        headingLevel: block.headingLevel,
      };
      sentences.push(item);
      paragraphs.push([item]);
      sentenceIdx += 1;
      return;
    }

    const split = splitIntoSentences(block.text);
    if (split.length === 0) return;

    const currentChapterIndex = Math.max(0, explicitChapters.length - 1);
    const paraSentences: SentenceItem[] = [];
    for (const sText of split) {
      const item: SentenceItem = {
        index: sentenceIdx,
        paragraphIndex: pIdx,
        chapterIndex: currentChapterIndex,
        text: sText,
        isHeading: false,
        headingLevel: 0,
      };
      sentences.push(item);
      paraSentences.push(item);
      sentenceIdx += 1;
    }
    paragraphs.push(paraSentences);
  });

  // Build final chapters list
  const chapters: ChapterItem[] = [];

  if (explicitChapters.length > 0) {
    // If prose exists before the first detected chapter, add an intro section
    if (explicitChapters[0].startSentenceIndex > 0) {
      chapters.push({
        id: 'ch-0',
        index: 0,
        title: fallbackTitle,
        startSentenceIndex: 0,
        endSentenceIndex: explicitChapters[0].startSentenceIndex - 1,
        level: 1,
      });
    }

    explicitChapters.forEach((ch, idx) => {
      const nextStart =
        idx + 1 < explicitChapters.length
          ? explicitChapters[idx + 1].startSentenceIndex - 1
          : Math.max(ch.startSentenceIndex, sentences.length - 1);
      const chapIndex = chapters.length;
      chapters.push({
        id: `ch-${chapIndex}`,
        index: chapIndex,
        title: ch.title,
        startSentenceIndex: ch.startSentenceIndex,
        endSentenceIndex: nextStart,
        level: ch.level,
      });
    });
  } else if (sentences.length > 0) {
    // Fallback auto-sectioning every ~1,800 characters for long chapterless TXT files
    const TARGET_CHARS_PER_SECTION = 1800;
    let accumChars = 0;
    let sectionStart = 0;

    for (let i = 0; i < sentences.length; i++) {
      accumChars += sentences[i].text.length;
      const isLast = i === sentences.length - 1;
      if (accumChars >= TARGET_CHARS_PER_SECTION || isLast) {
        const chapIndex = chapters.length;
        const preview = sentences[sectionStart].text.slice(0, 22);
        chapters.push({
          id: `ch-${chapIndex}`,
          index: chapIndex,
          title:
            chapters.length === 0 && isLast
              ? fallbackTitle
              : `${chapIndex + 1}부 · ${preview}${sentences[sectionStart].text.length > 22 ? '…' : ''}`,
          startSentenceIndex: sectionStart,
          endSentenceIndex: i,
          level: 2,
        });
        sectionStart = i + 1;
        accumChars = 0;
      }
    }
  }

  // Re-assign exact chapterIndex on every sentence
  for (const ch of chapters) {
    for (
      let i = ch.startSentenceIndex;
      i <= ch.endSentenceIndex && i < sentences.length;
      i++
    ) {
      sentences[i].chapterIndex = ch.index;
    }
  }

  return { sentences, chapters, paragraphs };
}

/**
 * Extracts a clean title and optional author from filename and top lines.
 */
export function inferBookMetadata(
  fileName: string,
  rawText: string,
): { title: string; author: string; format: BookFormat } {
  const lower = fileName.toLowerCase();
  const format: BookFormat = lower.endsWith('.md') || lower.endsWith('.markdown') ? 'md' : 'txt';
  const baseName = fileName.replace(/\.(txt|md|markdown)$/i, '').trim() || '제목 없는 전자책';

  // Check if the first non-empty line is a Markdown H1
  const firstLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 5);

  let title = baseName.slice(0, 200);
  let author = '직접 불러온 자료';

  if (format === 'md' && firstLines[0]?.startsWith('# ')) {
    const h1 = stripInlineMarkdown(firstLines[0].slice(2).trim());
    if (h1.length >= 1 && h1.length <= 120) {
      title = h1;
    }
  }

  // Simple author pattern check in first few lines (e.g., "지은이: 홍길동", "저자: ...")
  for (const line of firstLines) {
    const authorMatch = line.match(/^(?:지은이|저자|작가|Author)\s*[:：]\s*(.+)$/i);
    if (authorMatch && authorMatch[1].trim().length <= 80) {
      author = authorMatch[1].trim();
      break;
    }
  }

  return { title, author, format };
}

export function estimateReadingMinutes(totalChars: number, rate = 1.0): number {
  // Average Korean reading aloud speed is roughly 320 chars/min at 1.0x
  const charsPerMinute = 320 * Math.max(0.5, rate);
  return Math.max(1, Math.round(totalChars / charsPerMinute));
}
