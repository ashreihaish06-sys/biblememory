export interface Verse {
  id: number;
  /** 예: "요한삼서 1:2" */
  reference: string;
  book: string;
  chapter: number;
  /** 예: "2" 또는 "1-3" */
  verseRange: string;
  /** 채점 대상 본문 (장절 제외) */
  text: string;
}

const HEADER_RE = /^(\d+)\.\s*(.+?)\s+(\d+):(\d+(?:-\d+)?)$/;

/**
 * "번호. 책이름 장:절" 헤더 + 본문 줄(들) 블록이 빈 줄로 구분된 텍스트를 파싱한다.
 * CRLF/LF/BOM 모두 안전하게 처리하며, 형식 오류는 즉시 예외로 알린다.
 */
export function parseVerses(raw: string): Verse[] {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n\s*\n/);
  return blocks.map((block, index) => {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const header = lines[0] ?? "";
    const match = HEADER_RE.exec(header);
    if (!match) {
      throw new Error(`헤더 형식 오류 (블록 ${index + 1}): "${header}"`);
    }
    const [, idStr, book, chapterStr, verseRange] = match;
    const id = Number(idStr);
    if (id !== index + 1) {
      throw new Error(`구절 번호가 순차적이지 않습니다: 예상 ${index + 1}, 실제 ${id}`);
    }
    const text = lines.slice(1).join(" ").replace(/\s+/g, " ").trim();
    if (!text) {
      throw new Error(`본문이 비어 있습니다: ${header}`);
    }
    return {
      id,
      reference: `${book} ${chapterStr}:${verseRange}`,
      book,
      chapter: Number(chapterStr),
      verseRange,
      text,
    };
  });
}
