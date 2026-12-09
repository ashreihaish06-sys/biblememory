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

/** 겹받침이 모음(ㅇ) 앞에서 분리될 때 [앞 음절에 남는 받침, 뒤 음절 초성으로 옮겨가는 자음] */
const DOUBLE_JONG_LIAISON: Record<string, readonly [keep: string, move: string]> = {
  "ㄳ": ["ㄱ", "ㅆ"],
  "ㄵ": ["ㄴ", "ㅈ"],
  "ㄺ": ["ㄹ", "ㄱ"],
  "ㄻ": ["ㄹ", "ㅁ"],
  "ㄼ": ["ㄹ", "ㅂ"],
  "ㄽ": ["ㄹ", "ㅆ"],
  "ㄾ": ["ㄹ", "ㅌ"],
  "ㄿ": ["ㄹ", "ㅍ"],
  "ㅄ": ["ㅂ", "ㅆ"],
};

/** 뒤 음절 초성 'ㅎ'과 만나 거센소리로 축약될 때 [앞 음절에 남는 받침, 축약된 초성] */
const JONG_PLUS_HIEUT: Record<string, readonly [keep: string, aspirated: string]> = {
  "ㄱ": ["", "ㅋ"],
  "ㄲ": ["", "ㅋ"],
  "ㅋ": ["", "ㅋ"],
  "ㄺ": ["ㄹ", "ㅋ"],
  "ㄷ": ["", "ㅌ"],
  "ㅅ": ["", "ㅌ"],
  "ㅆ": ["", "ㅌ"],
  "ㅌ": ["", "ㅌ"],
  "ㄳ": ["ㄱ", "ㅌ"],
  "ㅄ": ["ㅂ", "ㅌ"],
  "ㅈ": ["", "ㅊ"],
  "ㅊ": ["", "ㅊ"],
  "ㄵ": ["ㄴ", "ㅊ"],
  "ㅂ": ["", "ㅍ"],
  "ㅍ": ["", "ㅍ"],
  "ㄼ": ["ㄹ", "ㅍ"],
  "ㄿ": ["ㄹ", "ㅍ"],
};

const HIEUT_ASPIRATE_NEXT: Record<string, string> = {
  "ㄱ": "ㅋ",
  "ㄷ": "ㅌ",
  "ㅈ": "ㅊ",
};

const TENSE_CHO_MAP: Record<string, string> = {
  "ㄱ": "ㄲ",
  "ㄷ": "ㄸ",
  "ㅂ": "ㅃ",
  "ㅅ": "ㅆ",
  "ㅈ": "ㅉ",
};

export interface PhoneticSyllableToken {
  isHangul: boolean;
  raw: string;
  cho: string;
  jung: string;
  /** 비어두/조사 '의'처럼 복수 발음(ㅢ/ㅔ/ㅣ)이 표준으로 허용되는 중성 후보 집합 */
  jungs: readonly string[];
  jong: string;
}

export interface PhoneticCharProfile {
  word: PhoneticSyllableToken;
  phrase: PhoneticSyllableToken;
}

function cloneToken(t: PhoneticSyllableToken): PhoneticSyllableToken {
  return {
    isHangul: t.isHangul,
    raw: t.raw,
    cho: t.cho,
    jung: t.jung,
    jungs: t.jungs,
    jong: t.jong,
  };
}

function normalizeVowel(cho: string, jung: string): string {
  if ((cho === "ㅈ" || cho === "ㅉ" || cho === "ㅊ") && jung === "ㅕ") {
    return "ㅓ";
  }
  if (jung === "ㅖ" && cho !== "ㅇ" && cho !== "ㄹ") {
    return "ㅐ";
  }
  return JUNG_MAP[jung] ?? jung;
}

function applyHieutRules(tokens: PhoneticSyllableToken[]): void {
  for (let i = 0; i < tokens.length - 1; i++) {
    const curr = tokens[i];
    const next = tokens[i + 1];
    if (!curr.isHangul || !next.isHangul) continue;

    // 1) 앞 받침 ㅎ/ㄶ/ㅀ + 뒤 초성
    if (curr.jong === "ㅎ" || curr.jong === "ㄶ" || curr.jong === "ㅀ") {
      const rem = curr.jong === "ㄶ" ? "ㄴ" : curr.jong === "ㅀ" ? "ㄹ" : "";
      if (next.cho === "ㅇ") {
        // 모음 앞 ㅎ 탈락 (남은 ㄴ/ㄹ은 다음 연음 단계에서 뒤 초성으로 이동)
        curr.jong = rem;
      } else if (HIEUT_ASPIRATE_NEXT[next.cho]) {
        curr.jong = rem;
        next.cho = HIEUT_ASPIRATE_NEXT[next.cho];
      } else if (next.cho === "ㅅ") {
        curr.jong = rem;
        next.cho = "ㅆ";
      } else if (next.cho === "ㄴ") {
        if (curr.jong === "ㅀ") {
          curr.jong = "ㄹ";
          next.cho = "ㄹ";
        } else {
          curr.jong = "ㄴ";
        }
      }
      continue;
    }

    // 2) 앞 장애음 받침 + 뒤 초성 'ㅎ' 거센소리 축약 (박혔나니→바켰나니, 못하게→모타게)
    if (next.cho === "ㅎ" && curr.jong && JONG_PLUS_HIEUT[curr.jong]) {
      const [keep, aspirated] = JONG_PLUS_HIEUT[curr.jong];
      curr.jong = keep;
      next.cho = aspirated;
    }
  }
}

function applyLiaison(tokens: PhoneticSyllableToken[], allowDoubleSplit: boolean): void {
  for (let i = 0; i < tokens.length - 1; i++) {
    const curr = tokens[i];
    const next = tokens[i + 1];
    if (!curr.isHangul || !next.isHangul) continue;
    if (!curr.jong || curr.jong === "ㅇ" || next.cho !== "ㅇ") continue;

    if (allowDoubleSplit && DOUBLE_JONG_LIAISON[curr.jong]) {
      const [keep, move] = DOUBLE_JONG_LIAISON[curr.jong];
      curr.jong = keep;
      next.cho = move;
    } else {
      next.cho = curr.jong;
      curr.jong = "";
    }
  }
}

function applyRepresentativeCoda(tokens: PhoneticSyllableToken[]): void {
  for (let i = 0; i < tokens.length; i++) {
    const curr = tokens[i];
    if (!curr.isHangul || !curr.jong) continue;
    const next = i + 1 < tokens.length && tokens[i + 1].isHangul ? tokens[i + 1] : null;

    // 용언 어간 받침 ㄵ 뒤 ㄱ/ㄷ/ㅅ/ㅈ 된소리화 (앉지→안찌, 앉고→안꼬)
    if (curr.jong === "ㄵ" && next && (next.cho === "ㄱ" || next.cho === "ㄷ" || next.cho === "ㅅ" || next.cho === "ㅈ")) {
      next.cho = TENSE_CHO_MAP[next.cho] ?? next.cho;
    }

    // 표준 발음법 예외: '밟-'은 자음 앞에서 [밥], 'ㄺ'은 'ㄱ' 앞에서 [ㄹ]
    if (curr.raw === "밟") {
      curr.jong = "ㅂ";
    } else if (curr.jong === "ㄺ" && next?.cho === "ㄱ") {
      curr.jong = "ㄹ";
    } else {
      curr.jong = JONG_MAP[curr.jong] ?? curr.jong;
    }
  }
}

function applyAssimilationAndTensification(tokens: PhoneticSyllableToken[]): void {
  for (let i = 0; i < tokens.length - 1; i++) {
    const curr = tokens[i];
    const next = tokens[i + 1];
    if (!curr.isHangul || !next.isHangul || !curr.jong) continue;

    // 1) ㅁ/ㅇ/ㄱ/ㅂ/ㄷ 뒤 'ㄹ'의 비음화 (능력→능녁, 합력→합녁→함녁)
    if (
      next.cho === "ㄹ" &&
      (curr.jong === "ㅁ" || curr.jong === "ㅇ" || curr.jong === "ㄱ" || curr.jong === "ㅂ" || curr.jong === "ㄷ")
    ) {
      next.cho = "ㄴ";
    }

    // 2) 장애음(ㄱ/ㄷ/ㅂ)이 비음(ㄴ/ㅁ) 앞에서 비음화 (있는→인는, 받는→반는, 없는→엄는)
    if (next.cho === "ㄴ" || next.cho === "ㅁ") {
      if (curr.jong === "ㄱ") curr.jong = "ㅇ";
      else if (curr.jong === "ㄷ") curr.jong = "ㄴ";
      else if (curr.jong === "ㅂ") curr.jong = "ㅁ";
    }

    // 3) 유음화 (진리→질리, 신령→실령, 칼날→칼랄)
    if (curr.jong === "ㄴ" && next.cho === "ㄹ") {
      curr.jong = "ㄹ";
    } else if (curr.jong === "ㄹ" && next.cho === "ㄴ") {
      next.cho = "ㄹ";
    }

    // 4) 장애음(ㄱ/ㄷ/ㅂ) 뒤 경음화 (있고→읻꼬, 것들의→걷뜨레, 십자가→십짜가)
    if (curr.jong === "ㄱ" || curr.jong === "ㄷ" || curr.jong === "ㅂ") {
      next.cho = TENSE_CHO_MAP[next.cho] ?? next.cho;
    }
  }
}

function finalizeVowels(tokens: PhoneticSyllableToken[]): void {
  for (const t of tokens) {
    if (!t.isHangul) continue;
    const norm = normalizeVowel(t.cho, t.jung);
    if (t.jungs.length > 1) {
      const set = new Set<string>();
      for (const j of t.jungs) set.add(normalizeVowel(t.cho, j));
      t.jung = norm;
      t.jungs = Array.from(set);
    } else {
      t.jung = norm;
      t.jungs = [norm];
    }
  }
}

/** 한 어절(공백 없는 연속 음절) 내부의 표준 발음법 G2P 변환 */
function runWordG2P(chars: readonly string[]): PhoneticSyllableToken[] {
  const tokens: PhoneticSyllableToken[] = chars.map((ch, idx) => {
    const d = decomposeSyllable(ch);
    if (!d) {
      const low = ch.toLowerCase();
      return { isHangul: false, raw: low, cho: low, jung: "", jungs: [""], jong: "" };
    }
    const [cho, origJung, jong] = d;
    // 표준 발음법 제5항: 자음 첫소리 + 'ㅢ'는 [ㅣ], 비어두/조사 '의'는 [ㅢ/ㅔ/ㅣ] 모두 허용
    if (origJung === "ㅢ") {
      if (cho !== "ㅇ") {
        return { isHangul: true, raw: ch, cho, jung: "ㅣ", jungs: ["ㅣ"], jong };
      }
      if (idx > 0 && jong === "") {
        return { isHangul: true, raw: ch, cho, jung: "ㅢ", jungs: ["ㅢ", "ㅐ", "ㅣ"], jong };
      }
    }
    return { isHangul: true, raw: ch, cho, jung: origJung, jungs: [origJung], jong };
  });

  // 어절 내부 구개음화 (같이→가치, 굳이→구지, 닫혀→다쳐)
  for (let i = 0; i < tokens.length - 1; i++) {
    const curr = tokens[i];
    const next = tokens[i + 1];
    if (!curr.isHangul || !next.isHangul) continue;
    const isI = next.cho === "ㅇ" && next.jung === "ㅣ";
    const isHi = next.cho === "ㅎ" && (next.jung === "ㅣ" || next.jung === "ㅕ");
    if (curr.jong === "ㄷ" && isI) {
      curr.jong = "";
      next.cho = "ㅈ";
    } else if (curr.jong === "ㅌ" && isI) {
      curr.jong = "";
      next.cho = "ㅊ";
    } else if (curr.jong === "ㄾ" && isI) {
      curr.jong = "ㄹ";
      next.cho = "ㅊ";
    } else if (curr.jong === "ㄷ" && isHi) {
      curr.jong = "";
      next.cho = "ㅊ";
    }
  }

  applyHieutRules(tokens);
  applyLiaison(tokens, true);
  applyRepresentativeCoda(tokens);
  applyAssimilationAndTensification(tokens);
  finalizeVowels(tokens);

  return tokens;
}

/**
 * 어절 배열을 받아 각 글자의 [어절 단위 발음, 문장 연결 발음] 프로필을 생성한다.
 * 어절 경계를 넘나드는 연음·비음화(예: "복 있는"↔"보긴는")와 어절 단독 발음을 모두 수용한다.
 */
export function buildPhoneticProfiles(words: readonly string[]): PhoneticCharProfile[] {
  const wordTokens: PhoneticSyllableToken[] = [];
  for (const w of words) {
    const chars = Array.from(w.replace(/[^\p{L}\p{N}]/gu, ""));
    if (chars.length === 0) continue;
    wordTokens.push(...runWordG2P(chars));
  }

  const phraseTokens = wordTokens.map(cloneToken);
  applyHieutRules(phraseTokens);
  applyLiaison(phraseTokens, false);
  applyAssimilationAndTensification(phraseTokens);
  finalizeVowels(phraseTokens);

  return wordTokens.map((wt, i) => ({
    word: wt,
    phrase: phraseTokens[i],
  }));
}

export function tokensMatch(a: PhoneticSyllableToken, b: PhoneticSyllableToken): boolean {
  if (!a.isHangul || !b.isHangul) return a.raw === b.raw;
  if (a.cho !== b.cho || a.jong !== b.jong) return false;
  for (const ja of a.jungs) {
    if (b.jungs.includes(ja)) return true;
  }
  return false;
}

export function isPhoneticProfileMatch(a: PhoneticCharProfile, b: PhoneticCharProfile): boolean {
  return (
    tokensMatch(a.phrase, b.phrase) ||
    tokensMatch(a.word, b.word) ||
    tokensMatch(a.phrase, b.word) ||
    tokensMatch(a.word, b.phrase)
  );
}

function tokenJamoDist(a: PhoneticSyllableToken, b: PhoneticSyllableToken): number {
  if (!a.isHangul || !b.isHangul) return a.raw === b.raw ? 0 : 3;
  let d = 0;
  if (a.cho !== b.cho) d++;
  let jungSame = false;
  for (const ja of a.jungs) {
    if (b.jungs.includes(ja)) {
      jungSame = true;
      break;
    }
  }
  if (!jungSame) d++;
  if (a.jong !== b.jong) d++;
  return d;
}

export function phoneticProfileDistance(a: PhoneticCharProfile, b: PhoneticCharProfile): number {
  return Math.min(tokenJamoDist(a.phrase, b.phrase), tokenJamoDist(a.word, b.word));
}

function serializeToken(t: PhoneticSyllableToken): string {
  if (!t.isHangul) return t.raw;
  return t.cho + t.jung + t.jong;
}

/** 한 글자의 단독 발음 근사 키 (하위 호환 유지) */
export function phoneticCharKey(ch: string): string {
  const j = decomposeSyllable(ch);
  if (!j) return ch.toLowerCase();
  const [cho, jung, jong] = j;
  return cho + normalizeVowel(cho, jung) + (JONG_MAP[jong] ?? jong);
}

/** 문장 또는 단어의 연결 발음(표준 발음법 G2P) 정규화 키 */
export function phoneticKey(s: string): string {
  const words = s.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const profiles = buildPhoneticProfiles(words);
  return profiles.map((p) => serializeToken(p.phrase)).join("|");
}

/** 조사·모음 '의' 복수 표준 발음까지 포함해 두 문자열의 연결 발음이 동일한지 판정 */
export function phoneticEqual(a: string, b: string): boolean {
  const pa = buildPhoneticProfiles(a.trim().split(/\s+/).filter(Boolean));
  const pb = buildPhoneticProfiles(b.trim().split(/\s+/).filter(Boolean));
  if (pa.length !== pb.length) return false;
  for (let i = 0; i < pa.length; i++) {
    if (!isPhoneticProfileMatch(pa[i], pb[i])) return false;
  }
  return true;
}
