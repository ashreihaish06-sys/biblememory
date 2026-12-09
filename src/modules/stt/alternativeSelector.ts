import { decomposeSyllable, jamoDistance } from "../grader/hangulJamo";
import { normalizeNumbers } from "../grader/numberNormalizer";
import {
  buildPhoneticProfiles,
  isPhoneticProfileMatch,
  phoneticProfileDistance,
  type PhoneticCharProfile,
} from "../grader/phoneticNormalizer";
import type { RecognitionResultLike } from "./types";

const GAP_PENALTY = 0.8;
const OUTER_UNMATCHED_PENALTY = 0.25;

interface PreparedSequence {
  chars: string[];
  profiles: PhoneticCharProfile[];
}

let cachedRefRaw = "";
let cachedRefPrepared: PreparedSequence | null = null;

function stripNonText(s: string): string {
  return s.replace(/[^\p{L}\p{N}]/gu, "");
}

function cleanSpaces(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function prepareSequence(text: string): PreparedSequence {
  const words = text.split(/\s+/).filter((w) => stripNonText(w));
  const chars: string[] = [];
  for (const w of words) {
    for (const ch of stripNonText(w)) {
      chars.push(ch);
    }
  }
  return {
    chars,
    profiles: buildPhoneticProfiles(words),
  };
}

function getPreparedReference(referenceText: string, candidate: string): PreparedSequence {
  if (/\d/.test(referenceText)) {
    return prepareSequence(normalizeNumbers(referenceText, candidate));
  }
  if (cachedRefRaw === referenceText && cachedRefPrepared) {
    return cachedRefPrepared;
  }
  cachedRefRaw = referenceText;
  cachedRefPrepared = prepareSequence(referenceText);
  return cachedRefPrepared;
}

function charMatchGain(
  refCh: string,
  hypCh: string,
  refProf: PhoneticCharProfile,
  hypProf: PhoneticCharProfile,
): number {
  if (refCh === hypCh) return 1.0;
  if (isPhoneticProfileMatch(refProf, hypProf)) return 0.96;
  if (decomposeSyllable(refCh) && decomposeSyllable(hypCh)) {
    const d = Math.min(jamoDistance(refCh, hypCh), phoneticProfileDistance(refProf, hypProf));
    if (d === 1) return 0.7;
    if (d === 2) return 0.2;
  }
  return -0.8;
}

interface AlignmentScore {
  effective: number;
  maxLocal: number;
}

function scoreCandidateAgainstReference(candidate: string, referenceText: string): AlignmentScore {
  const ref = getPreparedReference(referenceText, candidate);
  const normCandText = normalizeNumbers(candidate, referenceText);
  const hyp = prepareSequence(normCandText);

  const R = ref.chars.length;
  const H = hyp.chars.length;
  if (R === 0 || H === 0) return { effective: -Infinity, maxLocal: 0 };

  const W = H + 1;
  const sw = new Float64Array((R + 1) * W);
  const startJ = new Int32Array((R + 1) * W);
  for (let i = 0; i <= R; i++) {
    for (let j = 0; j <= H; j++) {
      startJ[i * W + j] = j;
    }
  }

  let maxLocal = 0;
  let bestEffective = -Infinity;

  for (let i = 1; i <= R; i++) {
    for (let j = 1; j <= H; j++) {
      const idx = i * W + j;
      const gain = charMatchGain(ref.chars[i - 1], hyp.chars[j - 1], ref.profiles[i - 1], hyp.profiles[j - 1]);

      const diagIdx = (i - 1) * W + (j - 1);
      const upIdx = (i - 1) * W + j;
      const leftIdx = i * W + (j - 1);

      const diag = sw[diagIdx] + gain;
      const up = sw[upIdx] - GAP_PENALTY;
      const left = sw[leftIdx] - GAP_PENALTY;

      let val = 0;
      let sj = j;

      if (diag > val) {
        val = diag;
        sj = sw[diagIdx] > 0 ? startJ[diagIdx] : j - 1;
      }
      if (up > val) {
        val = up;
        sj = startJ[upIdx];
      }
      if (left > val) {
        val = left;
        sj = startJ[leftIdx];
      }

      sw[idx] = val;
      startJ[idx] = sj;

      if (val > maxLocal) maxLocal = val;
      if (val > 0) {
        const matchedSpanH = j - sj;
        const unmatchedH = Math.max(0, H - matchedSpanH);
        const eff = val - OUTER_UNMATCHED_PENALTY * unmatchedH;
        if (eff > bestEffective) bestEffective = eff;
      }
    }
  }

  // 원문 표기 그대로 인식된 후보를 숫자 변환된 후보보다 미세하게 우선 ("십일조" > "11조" > "12조")
  const digitPenalty = candidate !== normCandText ? 0.01 : 0;
  return {
    effective: bestEffective - digitPenalty,
    maxLocal,
  };
}

/**
 * Web Speech API RecognitionResult의 다중 후보(r[0]..r[r.length-1]) 중
 * 현재 암송 구절 본문(referenceText)과 발음·자모 유사도가 가장 높은 후보를 선택한다.
 * referenceText가 없거나 원문과 무관한 발화일 때는 기본 후보(r[0])를 그대로 유지한다.
 */
export function selectBestAlternative(result: RecognitionResultLike | undefined, referenceText?: string): string {
  if (!result || result.length === 0) return "";
  const primary = cleanSpaces(result[0]?.transcript ?? "");
  if (!referenceText || !referenceText.trim() || result.length <= 1) {
    if (primary) return primary;
    for (let k = 1; k < result.length; k++) {
      const fallback = cleanSpaces(result[k]?.transcript ?? "");
      if (fallback) return fallback;
    }
    return "";
  }

  const refCharCount = stripNonText(referenceText).length;
  if (refCharCount === 0) return primary;

  const minRequiredLocal = Math.min(1.5, refCharCount * 0.7);
  const scored = new Map<string, AlignmentScore>();

  const getScore = (text: string): AlignmentScore => {
    const existing = scored.get(text);
    if (existing) return existing;
    const computed = scoreCandidateAgainstReference(text, referenceText);
    scored.set(text, computed);
    return computed;
  };

  let bestText = primary;
  let bestScore = -Infinity;

  if (primary) {
    const primaryScore = getScore(primary);
    if (primaryScore.maxLocal >= minRequiredLocal) {
      bestScore = primaryScore.effective;
    }
  }

  for (let k = 1; k < result.length; k++) {
    const cand = cleanSpaces(result[k]?.transcript ?? "");
    if (!cand || cand === bestText) continue;
    if (!bestText) {
      bestText = cand;
    }
    const sc = getScore(cand);
    if (sc.maxLocal >= minRequiredLocal && sc.effective > bestScore + 1e-6) {
      bestScore = sc.effective;
      bestText = cand;
    }
  }

  return bestText;
}
