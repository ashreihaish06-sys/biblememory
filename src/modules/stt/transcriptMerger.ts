/**
 * 긴 문장 STT의 핵심: 세션이 끊겼다 이어질 때와 Android Chrome의 중복 누적 버그에서
 * 텍스트를 손실/중복 없이 이어붙인다.
 *
 * - mergeTranscripts: 세션 간 병합 (재시작 경계의 겹침 제거)
 * - foldSessionResults: 한 세션 안의 final 결과들 병합 (누적 재전송/교정본 처리)
 */

const STRIP_RE = /[\s.,!?·~"'“”‘’()\-]/g;

export function compact(s: string): string {
  return s.replace(STRIP_RE, "");
}

function isStripped(ch: string): boolean {
  STRIP_RE.lastIndex = 0;
  return /[\s.,!?·~"'“”‘’()\-]/.test(ch);
}

function normalizeSpaces(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function commonPrefixLength(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}

/** compact 기준 앞 n글자를 원문 b에서 잘라낸 나머지를 반환 */
function dropCompactPrefix(b: string, n: number): string {
  let count = 0;
  let i = 0;
  while (i < b.length && count < n) {
    if (!isStripped(b[i])) count++;
    i++;
  }
  return b.slice(i).trim();
}

/** compact 문자열에서 각 단어가 시작하는 위치 집합 */
function wordStartOffsets(s: string): Set<number> {
  const starts = new Set<number>();
  let offset = 0;
  for (const w of s.split(" ")) {
    const c = compact(w);
    if (!c) continue;
    starts.add(offset);
    offset += c.length;
  }
  return starts;
}

/** compact 문자열에서 각 단어가 끝나는 위치(길이) 집합 */
function wordEndOffsets(s: string): Set<number> {
  const ends = new Set<number>();
  let offset = 0;
  for (const w of s.split(" ")) {
    const c = compact(w);
    if (!c) continue;
    offset += c.length;
    ends.add(offset);
  }
  return ends;
}

const MIN_OVERLAP_CHARS = 2;

export interface MergeOptions {
  /** 같은 세션 안에서만 사용: b가 a를 고쳐 다시 보낸 누적본이면 b로 교체 */
  allowRewrite?: boolean;
}

export function mergeTranscripts(aRaw: string, bRaw: string, opts: MergeOptions = {}): string {
  const a = normalizeSpaces(aRaw);
  const b = normalizeSpaces(bRaw);
  if (!a) return b;
  if (!b) return a;

  const ca = compact(a);
  const cb = compact(b);
  if (!cb) return a;
  if (!ca) return b;

  // 1) b가 a 전체를 앞부분에 포함 (누적 재전송) → b
  if (cb.startsWith(ca)) return b;
  // 2) b가 이미 a의 끝부분 (중복 재전송) → a
  if (ca.endsWith(cb)) return a;

  // 3) 같은 세션 내 교정 누적본 (앞부분 일치 + 길이 비슷하거나 더 김) → b
  if (opts.allowRewrite) {
    const prefix = commonPrefixLength(ca, cb);
    if (prefix >= Math.min(6, ca.length) && cb.length >= ca.length * 0.8) return b;
  }

  // 4) 재시작 경계의 접미사-접두사 겹침 제거 (단어 경계에 맞는 2글자 이상 겹침만)
  const aStarts = wordStartOffsets(a);
  const bEnds = wordEndOffsets(b);
  const maxLen = Math.min(ca.length, cb.length);
  for (let len = maxLen; len >= MIN_OVERLAP_CHARS; len--) {
    if (!bEnds.has(len)) continue;
    if (!aStarts.has(ca.length - len)) continue;
    if (ca.endsWith(cb.slice(0, len))) {
      const rest = dropCompactPrefix(b, len);
      return rest ? `${a} ${rest}` : a;
    }
  }

  return `${a} ${b}`;
}

/** 한 인식 세션 안의 final 결과 목록(인덱스 순)을 하나의 문장으로 병합 */
export function foldSessionResults(finals: readonly string[]): string {
  return finals.reduce<string>((acc, t) => mergeTranscripts(acc, t, { allowRewrite: true }), "");
}
