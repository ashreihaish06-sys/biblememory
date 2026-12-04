const CHO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const JUNG = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ"];
const JONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

const BASE = 0xac00;
const LAST = 0xd7a3;

export type Jamo3 = [cho: string, jung: string, jong: string];

/** 완성형 한글 한 글자를 [초성, 중성, 종성]으로 분해. 한글이 아니면 null */
export function decomposeSyllable(ch: string): Jamo3 | null {
  const code = ch.charCodeAt(0);
  if (ch.length !== 1 || code < BASE || code > LAST) return null;
  const idx = code - BASE;
  return [CHO[Math.floor(idx / 588)], JUNG[Math.floor((idx % 588) / 28)], JONG[idx % 28]];
}

export function composeSyllable(cho: string, jung: string, jong = ""): string {
  const c = CHO.indexOf(cho);
  const j = JUNG.indexOf(jung);
  const t = JONG.indexOf(jong);
  if (c < 0 || j < 0 || t < 0) throw new Error(`잘못된 자모: ${cho}${jung}${jong}`);
  return String.fromCharCode(BASE + c * 588 + j * 28 + t);
}

/** 두 음절의 자모 차이 개수 (0~3). 한글이 아니면 같으면 0, 다르면 3 */
export function jamoDistance(a: string, b: string): number {
  if (a === b) return 0;
  const ja = decomposeSyllable(a);
  const jb = decomposeSyllable(b);
  if (!ja || !jb) return 3;
  let d = 0;
  for (let i = 0; i < 3; i++) if (ja[i] !== jb[i]) d++;
  return d;
}
