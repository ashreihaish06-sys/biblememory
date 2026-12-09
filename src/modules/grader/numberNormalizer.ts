import { jamoDistance } from "./hangulJamo";

const SINO_DIGITS = ["영", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"] as const;
const SINO_LARGE_UNITS = ["", "만", "억"] as const;

const NATIVE_TENS = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"] as const;
const NATIVE_NOUNS = ["", "하나", "둘", "셋", "넷", "다섯", "여섯", "일곱", "여덟", "아홉"] as const;
const NATIVE_DETS = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"] as const;

/** 문맥 상대방이 없을 때 고유어 수사를 기본 선택할 대표 단위 명사 첫 글자 */
const NATIVE_COUNTER_HEADS = new Set(["번", "개", "명", "살", "달", "곳"]);

function stripToText(s: string): string {
  return s.replace(/[^\p{L}\p{N}]/gu, "");
}

function chunkToSino(chunk: number, explicitLeadingOne = false): string {
  const thousands = Math.floor(chunk / 1000);
  const hundreds = Math.floor((chunk % 1000) / 100);
  const tens = Math.floor((chunk % 100) / 10);
  const ones = chunk % 10;

  let out = "";
  if (thousands > 0) {
    out += (thousands === 1 && !explicitLeadingOne ? "" : SINO_DIGITS[thousands]) + "천";
  }
  if (hundreds > 0) {
    const useOne = hundreds === 1 && explicitLeadingOne && thousands === 0;
    out += (hundreds === 1 && !useOne ? "" : SINO_DIGITS[hundreds]) + "백";
  }
  if (tens > 0) {
    const useOne = tens === 1 && explicitLeadingOne && thousands === 0 && hundreds === 0;
    out += (tens === 1 && !useOne ? "" : SINO_DIGITS[tens]) + "십";
  }
  if (ones > 0) {
    out += SINO_DIGITS[ones];
  }
  return out;
}

function toSinoKoreanVariants(n: number): string[] {
  if (n === 0) return ["영", "공"];

  const groups: number[] = [];
  let rem = n;
  while (rem > 0) {
    groups.push(rem % 10000);
    rem = Math.floor(rem / 10000);
  }
  if (groups.length > SINO_LARGE_UNITS.length) {
    return Array.from(String(n), (d) => SINO_DIGITS[Number(d)]);
  }

  const build = (explicitTopOne: boolean): string => {
    const parts: string[] = [];
    for (let g = groups.length - 1; g >= 0; g--) {
      const val = groups[g];
      if (val === 0) continue;
      const isTop = g === groups.length - 1;
      const unit = SINO_LARGE_UNITS[g];
      if (unit === "억") {
        const prefix = val === 1 ? "일" : chunkToSino(val, isTop && explicitTopOne);
        parts.push(prefix + unit);
      } else if (unit === "만") {
        const prefix = val === 1 ? (isTop && explicitTopOne ? "일" : "") : chunkToSino(val, isTop && explicitTopOne);
        parts.push(prefix + unit);
      } else {
        parts.push(chunkToSino(val, isTop && explicitTopOne));
      }
    }
    return parts.join("");
  };

  const primary = build(false);
  const explicit = build(true);
  const out = [primary];
  if (explicit !== primary) out.push(explicit);
  if (n === 6) out.push("륙");
  return out;
}

function toNativeKoreanVariants(n: number): string[] {
  if (n < 1 || n > 99) return [];
  const tens = Math.floor(n / 10);
  const unit = n % 10;
  const tStr = NATIVE_TENS[tens];
  const out: string[] = [];

  if (unit === 0) {
    out.push(tStr);
    if (n === 20) out.push("스무");
    return out;
  }

  const det = tStr + NATIVE_DETS[unit];
  const noun = tStr + NATIVE_NOUNS[unit];
  if (det !== noun) {
    out.push(det, noun);
  } else {
    out.push(noun);
  }

  if (n === 1) out.push("첫");
  if (n === 3) out.push("석", "서");
  if (n === 4) out.push("넉", "너");
  return out;
}

/**
 * 아라비아 숫자 문자열에 대해 가능한 한국어 읽기(한자어 수사 + 고유어 수사/관형사) 후보 목록을 반환한다.
 */
export function numberToKoreanReadings(numStr: string, rightChar = ""): string[] {
  const clean = numStr.replace(/,/g, "");
  if (!/^\d+$/.test(clean)) return [numStr];

  const seen = new Set<string>();
  const add = (s: string) => {
    if (s && !seen.has(s)) seen.add(s);
  };

  if (clean.length > 1 && clean.startsWith("0")) {
    add(Array.from(clean, (d) => SINO_DIGITS[Number(d)]).join(""));
  }

  const n = Number(clean);
  if (!Number.isSafeInteger(n) || clean.length > 12) {
    add(Array.from(clean, (d) => SINO_DIGITS[Number(d)]).join(""));
    return Array.from(seen);
  }

  if (n === 6 && rightChar === "월") add("유");
  if (n === 10 && rightChar === "월") add("시");
  if (n === 1 && rightChar === "째") add("첫");

  for (const s of toSinoKoreanVariants(n)) add(s);
  for (const s of toNativeKoreanVariants(n)) add(s);

  return Array.from(seen);
}

function charMatchesContext(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return jamoDistance(a, b) <= 1;
}

function scoreReadingAgainstCounterpart(
  cand: string,
  leftChar: string,
  rightChar: string,
  counterpartCompact: string,
): number {
  if (!counterpartCompact) return 0;

  let best = 0;
  let from = 0;
  while (from <= counterpartCompact.length - cand.length) {
    const idx = counterpartCompact.indexOf(cand, from);
    if (idx < 0) break;
    from = idx + 1;

    const cLeft = idx > 0 ? counterpartCompact[idx - 1] : "";
    const cRight = idx + cand.length < counterpartCompact.length ? counterpartCompact[idx + cand.length] : "";

    const leftExact = Boolean(leftChar) && cLeft === leftChar;
    const rightExact = Boolean(rightChar) && cRight === rightChar;
    const leftNear = Boolean(leftChar) && charMatchesContext(cLeft, leftChar);
    const rightNear = Boolean(rightChar) && charMatchesContext(cRight, rightChar);

    let score = 0;
    if (leftExact && rightExact) score = 6;
    else if (rightExact && (leftNear || !leftChar)) score = 5;
    else if (rightExact) score = 4;
    else if (leftExact && (rightNear || !rightChar)) score = 3.5;
    else if (rightNear) score = 3;
    else if (leftExact || leftNear) score = 2;
    else if (!leftChar && !rightChar) score = 1;

    if (score > best) best = score;
  }
  return best;
}

function defaultReading(cleanDigits: string, rightChar: string, candidates: string[]): string {
  const n = Number(cleanDigits);
  if (Number.isSafeInteger(n)) {
    if (n === 6 && rightChar === "월") return "유";
    if (n === 10 && rightChar === "월") return "시";
    if (rightChar === "째" && n >= 1 && n <= 99) {
      if (n === 1) return "첫";
      const tens = Math.floor(n / 10);
      const unit = n % 10;
      return NATIVE_TENS[tens] + (unit > 0 ? NATIVE_NOUNS[unit] : "");
    }
    if (NATIVE_COUNTER_HEADS.has(rightChar) && n >= 1 && n <= 20) {
      const native = toNativeKoreanVariants(n);
      if (native.length > 0) return native[0];
    }
  }
  return candidates[0] ?? cleanDigits;
}

interface DigitSpan {
  start: number;
  end: number;
  raw: string;
  leftChar: string;
  rightChar: string;
}

function findNeighborLetter(text: string, pos: number, dir: -1 | 1): string {
  let i = pos;
  while (i >= 0 && i < text.length) {
    const ch = text[i];
    if (/[\p{L}\p{N}]/u.test(ch)) return ch;
    i += dir;
  }
  return "";
}

/**
 * 문장 내 아라비아 숫자(쉼표 포함 예: 1,000)를 한글 수사로 정규화한다.
 * counterpart(비교 대상 문장)가 주어지면 해당 문맥과 가장 잘 일치하는 수사(한자어/고유어)를 선택한다.
 * 공백 구조는 그대로 보존하므로 어절 인덱스가 변하지 않는다.
 */
export function normalizeNumbers(text: string, counterpart?: string): string {
  if (!/\d/.test(text)) return text;

  const counterpartCompact = counterpart ? stripToText(counterpart) : "";
  const re = /\d+(?:,\d+)*/g;
  const spans: DigitSpan[] = [];
  let match: RegExpExecArray | null;

  while ((match = re.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    spans.push({
      start,
      end,
      raw: match[0],
      leftChar: findNeighborLetter(text, start - 1, -1),
      rightChar: findNeighborLetter(text, end, 1),
    });
  }

  if (spans.length === 0) return text;

  let cursor = 0;
  let result = "";
  for (const span of spans) {
    result += text.slice(cursor, span.start);
    const clean = span.raw.replace(/,/g, "");
    const candidates = numberToKoreanReadings(clean, span.rightChar);

    let chosen = "";
    if (counterpartCompact) {
      let bestScore = 0;
      let bestLen = 0;
      for (const cand of candidates) {
        const sc = scoreReadingAgainstCounterpart(cand, span.leftChar, span.rightChar, counterpartCompact);
        if (sc > bestScore || (sc > 0 && sc === bestScore && cand.length > bestLen)) {
          bestScore = sc;
          bestLen = cand.length;
          chosen = cand;
        }
      }
    }

    if (!chosen) {
      chosen = defaultReading(clean, span.rightChar, candidates);
    }

    result += chosen;
    cursor = span.end;
  }
  result += text.slice(cursor);
  return result;
}
