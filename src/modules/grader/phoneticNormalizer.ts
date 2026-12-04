import { decomposeSyllable } from "./hangulJamo";

/** 실제 발음에서 거의 구분되지 않는 모음 */
const JUNG_MAP: Record<string, string> = {
  "ㅔ": "ㅐ",
  "ㅖ": "ㅒ",
  "ㅚ": "ㅙ",
  "ㅞ": "ㅙ",
};

/** 받침 대표음 (7종성) */
const JONG_MAP: Record<string, string> = {
  "ㄲ": "ㄱ",
  "ㅋ": "ㄱ",
  "ㄳ": "ㄱ",
  "ㄺ": "ㄱ",
  "ㅅ": "ㄷ",
  "ㅆ": "ㄷ",
  "ㅈ": "ㄷ",
  "ㅊ": "ㄷ",
  "ㅌ": "ㄷ",
  "ㅎ": "ㄷ",
  "ㄵ": "ㄴ",
  "ㄶ": "ㄴ",
  "ㄻ": "ㅁ",
  "ㄼ": "ㄹ",
  "ㄽ": "ㄹ",
  "ㄾ": "ㄹ",
  "ㅀ": "ㄹ",
  "ㅍ": "ㅂ",
  "ㄿ": "ㅂ",
  "ㅄ": "ㅂ",
};

/** 한 글자의 발음 근사 키 (같은 키 = 소리가 사실상 같음) */
export function phoneticCharKey(ch: string): string {
  const j = decomposeSyllable(ch);
  if (!j) return ch.toLowerCase();
  const [cho, jung, jong] = j;
  return cho + (JUNG_MAP[jung] ?? jung) + (JONG_MAP[jong] ?? jong);
}

export function phoneticKey(s: string): string {
  return Array.from(s, phoneticCharKey).join("|");
}
