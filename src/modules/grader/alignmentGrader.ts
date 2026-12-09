import { jamoDistance, decomposeSyllable } from "./hangulJamo";
import {
  buildPhoneticProfiles,
  isPhoneticProfileMatch,
  phoneticProfileDistance,
  type PhoneticCharProfile,
} from "./phoneticNormalizer";
import { applyConfusionDict } from "./bibleConfusionDict";
import { normalizeNumbers } from "./numberNormalizer";

export const PASS_THRESHOLD = 0.88;
export const VERDICT_PASS = "통과" as const;
export const VERDICT_RETRY = "한 번 더" as const;

export type VerdictLabel = typeof VERDICT_PASS | typeof VERDICT_RETRY;
export type CharStatus = "correct" | "similar" | "wrong" | "missing";
export type WordStatus = CharStatus;

export interface WordResult {
  text: string;
  status: WordStatus;
}

export interface GradeResult {
  /** 0~1 내부 본문 일치도 (화면에는 퍼센트 대신 verdictLabel만 표시) */
  score: number;
  passed: boolean;
  /** 화면 표시용 판정 문구: "통과" | "한 번 더" */
  verdictLabel: VerdictLabel;
  /** 구절 마지막 부분까지 말했는지 */
  reachedEnd: boolean;
  /** 0~1 본문 중 어디까지 말했는지 */
  progress: number;
  words: WordResult[];
  /** 보정 사전 적용 후 비교에 쓰인 인식 텍스트 */
  normalizedHypothesis: string;
}

export interface GradeOptions {
  threshold?: number;
  useConfusionDict?: boolean;
}

/** 중간에 끼어든 군더더기 한 글자당 감점 (원문 글자 1개 = 1점 기준) */
const INSERTION_PENALTY = 0.5;

function stripNonText(s: string): string {
  return s.replace(/[^\p{L}\p{N}]/gu, "");
}

/** 음절 치환 비용(0~1)과 상태 */
function substitution(
  refCh: string,
  hypCh: string,
  refProf: PhoneticCharProfile,
  hypProf: PhoneticCharProfile,
): { cost: number; status: CharStatus } {
  if (refCh === hypCh) return { cost: 0, status: "correct" };
  if (isPhoneticProfileMatch(refProf, hypProf)) return { cost: 0.05, status: "similar" };
  if (decomposeSyllable(refCh) && decomposeSyllable(hypCh)) {
    const d = Math.min(jamoDistance(refCh, hypCh), phoneticProfileDistance(refProf, hypProf));
    if (d === 1) return { cost: 0.3, status: "similar" };
    if (d === 2) return { cost: 0.7, status: "wrong" };
  }
  return { cost: 1, status: "wrong" };
}

/**
 * 성경 본문(장절 제외)과 STT 인식 결과를 비교해 암송 점수를 계산한다.
 *
 * 1) 문장부호·띄어쓰기 제거 (STT 띄어쓰기 차이 무시)
 * 2) 고어체 오인식 보정 사전 (본문에 있는 단어로만)
 * 3) 음절 단위 semi-global 정렬: 치환 비용은 자모 차이·발음 근사로 계산
 *    - 인식문 앞/뒤 군더더기(예: "요한삼서 1장 2절")는 감점 없음
 *    - 재시작 경계에서 1~2음절이 빠져도 뒤 문장이 정상 정렬됨
 * 4) 원문 어절별 맞음/유사/오답/누락 판정
 */
export function gradeRecitation(reference: string, hypothesis: string, opts: GradeOptions = {}): GradeResult {
  const threshold = opts.threshold ?? PASS_THRESHOLD;
  const preCorrected = opts.useConfusionDict === false ? hypothesis : applyConfusionDict(hypothesis, reference);
  const normalizedReference = normalizeNumbers(reference, preCorrected);
  const normalizedHypNumbers = normalizeNumbers(preCorrected, normalizedReference);
  const corrected =
    opts.useConfusionDict === false
      ? normalizedHypNumbers
      : applyConfusionDict(normalizedHypNumbers, normalizedReference);

  const rawRefTokens = reference.split(/\s+/);
  const normRefTokens = normalizedReference.split(/\s+/);
  const refWords: string[] = [];
  const normRefWords: string[] = [];
  const refChars: string[] = [];
  const charWord: number[] = [];

  for (let ti = 0; ti < rawRefTokens.length; ti++) {
    const rawWord = rawRefTokens[ti];
    if (!stripNonText(rawWord)) continue;
    const wi = refWords.length;
    refWords.push(rawWord);
    const normWord = normRefTokens[ti] ?? rawWord;
    normRefWords.push(normWord);
    for (const ch of stripNonText(normWord)) {
      refChars.push(ch);
      charWord.push(wi);
    }
  }

  const hypWords = corrected.split(/\s+/).filter((w) => stripNonText(w));
  const hypChars: string[] = [];
  for (const w of hypWords) {
    for (const ch of stripNonText(w)) {
      hypChars.push(ch);
    }
  }
  const R = refChars.length;
  const H = hypChars.length;

  const statuses: CharStatus[] = new Array(R).fill("missing");
  let credit = 0;
  let insertions = 0;

  if (R > 0 && H > 0) {
    const refProfiles = buildPhoneticProfiles(normRefWords);
    const hypProfiles = buildPhoneticProfiles(hypWords);
    const W = H + 1;
    const dp = new Float64Array((R + 1) * W);
    const bt = new Uint8Array((R + 1) * W); // 1=대응, 2=원문 누락, 3=군더더기 삽입
    for (let i = 1; i <= R; i++) {
      dp[i * W] = i;
      bt[i * W] = 2;
    }
    // dp[0][j] = 0 : 인식문 앞부분 군더더기는 무료
    for (let i = 1; i <= R; i++) {
      for (let j = 1; j <= H; j++) {
        const sub = substitution(refChars[i - 1], hypChars[j - 1], refProfiles[i - 1], hypProfiles[j - 1]).cost;
        const diag = dp[(i - 1) * W + (j - 1)] + sub;
        const up = dp[(i - 1) * W + j] + 1;
        const left = dp[i * W + (j - 1)] + 1;
        let best = diag;
        let move = 1;
        // 동점일 때는 앞쪽 어절에 먼저 매칭되도록 up(뒤쪽 원문 누락 처리)을 우선한다
        if (up <= best) {
          best = up;
          move = 2;
        }
        if (left < best) {
          best = left;
          move = 3;
        }
        dp[i * W + j] = best;
        bt[i * W + j] = move;
      }
    }
    // 인식문 뒷부분 군더더기도 무료: 마지막 행의 최소값에서 역추적
    let j = 0;
    let bestEnd = Infinity;
    for (let k = 0; k <= H; k++) {
      if (dp[R * W + k] < bestEnd) {
        bestEnd = dp[R * W + k];
        j = k;
      }
    }
    let i = R;
    while (i > 0) {
      const move = j === 0 ? 2 : bt[i * W + j];
      if (move === 1) {
        const s = substitution(refChars[i - 1], hypChars[j - 1], refProfiles[i - 1], hypProfiles[j - 1]);
        statuses[i - 1] = s.status;
        if (s.status !== "wrong") credit += 1 - s.cost;
        i--;
        j--;
      } else if (move === 2) {
        statuses[i - 1] = "missing";
        i--;
      } else {
        insertions++;
        j--;
      }
    }
  }

  const score = R === 0 ? 0 : Math.max(0, Math.min(1, (credit - INSERTION_PENALTY * insertions) / R));

  const words: WordResult[] = refWords.map((text, wi) => {
    const st = statuses.filter((_, ci) => charWord[ci] === wi);
    const missing = st.filter((s) => s === "missing").length;
    const wrong = st.filter((s) => s === "wrong").length;
    let status: WordStatus;
    if (missing === st.length) status = "missing";
    else if ((missing + wrong) * 2 >= st.length) status = missing >= wrong ? "missing" : "wrong";
    else if (st.some((s) => s !== "correct")) status = "similar";
    else status = "correct";
    return { text, status };
  });

  let lastSpoken = -1;
  for (let k = R - 1; k >= 0; k--) {
    if (statuses[k] !== "missing") {
      lastSpoken = k;
      break;
    }
  }
  const progress = R === 0 ? 0 : (lastSpoken + 1) / R;
  const matchedChars = statuses.filter((s) => s === "correct" || s === "similar").length;
  const matchedRatio = R === 0 ? 0 : matchedChars / R;
  const tail = words.slice(-Math.min(2, words.length));
  const reachedEnd = R > 0 && matchedRatio >= 0.65 && tail.some((w) => w.status === "correct" || w.status === "similar");

  const passed = score >= threshold && reachedEnd;

  return {
    score: Math.round(score * 1000) / 1000,
    passed,
    verdictLabel: passed ? VERDICT_PASS : VERDICT_RETRY,
    reachedEnd,
    progress,
    words,
    normalizedHypothesis: corrected,
  };
}
