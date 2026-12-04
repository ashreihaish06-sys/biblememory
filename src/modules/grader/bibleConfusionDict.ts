/**
 * 개역개정 고어체/희소 어휘에 대한 STT 오인식 보정 사전.
 * [STT가 내놓는 오인식, 원문 표기]
 *
 * 보정은 "채점 중인 구절 본문에 원문 표기가 실제로 있을 때만" 적용한다.
 * (다른 구절 단어를 억지로 맞춰 주는 오탐을 막기 위함)
 * Android 실기기 /stt-lab 로그에서 발견되는 오인식을 계속 추가한다.
 */
export const BIBLE_CONFUSIONS: ReadonlyArray<readonly [wrong: string, right: string]> = [
  // 요 14:16 보혜사
  ["보회사", "보혜사"],
  ["보해사", "보혜사"],
  ["보예사", "보혜사"],
  ["보혜 사", "보혜사"],
  // 시 103:2 송축 / 은택
  ["성축", "송축"],
  ["송출", "송축"],
  ["은텍", "은택"],
  ["은핵", "은택"],
  // 사 40:31 곤비
  ["공비", "곤비"],
  ["곤기", "곤비"],
  // 신 28:2 청종
  ["청정하면", "청종하면"],
  ["청중하면", "청종하면"],
  // 빌 4:8 기림
  ["기름이 있든지", "기림이 있든지"],
  ["그림이 있든지", "기림이 있든지"],
  // 시 23:4 안위
  ["안이하시나이다", "안위하시나이다"],
  ["아니하시나이다", "안위하시나이다"],
  // 엡 6:11 간계
  ["마귀의 관계", "마귀의 간계"],
  // 말 3:10 십일조
  ["10일조", "십일조"],
  ["11조", "십일조"],
  // 2인칭 '네' → 구어 '니'
  ["니가", "네가"],
  ["니 영혼", "네 영혼"],
  ["니 모든", "네 모든"],
  ["니 입", "네 입"],
  ["니 마음", "네 마음"],
  ["니 하나님", "네 하나님"],
  ["니 길", "네 길"],
  ["니게", "네게"],
  // 기타 빈발
  ["범사의", "범사에"],
  ["말미아마", "말미암아"],
];

function compactKo(s: string): string {
  return s.replace(/\s+/g, "");
}

export function applyConfusionDict(hypothesis: string, reference: string): string {
  const refCompact = compactKo(reference);
  let out = hypothesis;
  for (const [wrong, right] of BIBLE_CONFUSIONS) {
    if (!refCompact.includes(compactKo(right))) continue;
    if (out.includes(wrong)) out = out.split(wrong).join(right);
  }
  return out;
}
