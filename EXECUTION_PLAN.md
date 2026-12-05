# 성경 암송 음성인식 앱 최종 실행 계획서 (Execution Plan)

> **목적**: `data/조용기목사_성경암송_50구절.txt`의 긴 한국어 성경 구절을 **스마트폰(Android Chrome)** 내장 음성인식(STT)으로 끊김·중복 없이 텍스트화하고, 본문 기준 암송을 채점하여 **`통과`** / **`한 번 더`**로 판정한 뒤 사용자가 **`[다음으로]`** 버튼을 직접 누를 때 다음 구절로 넘어가는 모바일 웹/PWA 앱을 구축하고 **GitHub + Vercel**에 배포한다.

---

## 1. 프로젝트 개요 및 확정 사양 (Locked Specifications)

| 항목 | 확정 사양 |
|---|---|
| **원본 데이터** | `data/조용기목사_성경암송_50구절.txt` (총 50구절, 평균 81자, 최단 31자 `히브리서 11:1`, 최장 166자/43어절 `시편 1:1-3`) |
| **장문 Top 5** | 1) `시편 1:1-3` (166자/43어절) · 2) `요한복음 14:1-3` (156자/42어절) · 3) `요한복음 14:16-17` (151자/40어절) · 4) `마가복음 11:23-24` (148자/37어절) · 5) `데살로니가전서 4:16-17` (147자/38어절) |
| **주력 타깃 기기** | **스마트폰 Android Chrome** 최우선 최적화 (모바일 웹 / PWA) |
| **핵심 암송 UX 플로우** | **① 준비(본문 표시)** → **[암송] 버튼 터치** → **② 암송(본문 즉시 숨김 + 음성인식만 동작)** → **③ 판정(`통과` 또는 `한 번 더` 표시 후 그대로 머무름 → 사용자가 `[다음으로]` 터치 시에만 다음 구절 이동)** |
| **채점 범위** | **장절 제외, 성경 본문만 채점** (사용자가 실수로 앞부분에 장절을 말해도 부분 정렬로 감점 방어) |
| **판정 및 화면 표시 규칙** | 내부 기준(`0.88` 이상 + 구절 끝부분 도달) 충족 시 **`통과`**, 미달 시 **`한 번 더`**만 표시 (**화면에 `%` 점수 숫자 일절 미표시**, 자동 구절 이동 없음) |
| **배포 인프라** | **GitHub** (소스 관리 + CI) + **Vercel** (자동 HTTPS 프리뷰 및 프로덕션 배포) |

---

## 2. 의도적 제외 범위 (Out of Scope)

핵심 기능인 **긴 문장 한국어 STT 정확도와 모바일 암송 UX 완성도**에 집중하기 위해 아래 항목은 의도적으로 제외한다.

1. **장절 포함 채점 모드 및 복잡한 채점 민감도 토글**: 본문 전용 88% 단일 기준으로 고정한다.
2. **회원가입/로그인 및 외부 DB 서버**: 진도와 최고 점수는 브라우저 `localStorage`에만 저장한다.
3. **유료 클라우드 STT(Whisper, Clova 등) 서버 연동**: 스마트폰 내장 Web Speech API만 사용한다. (단, `SttEngine` 어댑터 인터페이스는 유지하여 추후 확장 여지는 남긴다.)
4. **iOS 전용 복잡 우회 기능 및 다중 번역본 관리**: Android Chrome 완성도에 집중한다. (단, 카카오톡/네이버 인앱 브라우저 감지 및 Chrome 열기 안내는 포함한다.)
5. **과도한 부가 기능**: TTS 음성 낭독, 소셜 공유, 랭킹/커뮤니티, 초성/어절 힌트 세분화 등은 제외한다.

---

## 3. 기술 스택 및 모듈 아키텍처

- **프레임워크**: `Next.js (App Router)` + `TypeScript` + `Tailwind CSS`
- **테스트**: `Vitest` + `React Testing Library` (단위/통합/스트레스 테스트) + `Playwright` (모바일 뷰포트 E2E)
- **배포/CI**: `GitHub Actions` + `Vercel` (HTTPS 기본 제공)

```text
biblememory/
├── data/
│   └── 조용기목사_성경암송_50구절.txt     # 원본 50구절 데이터
├── src/
│   ├── modules/
│   │   ├── bible/                         # [모듈 1] 성경 데이터 파서
│   │   │   ├── parser.ts                  # CRLF/LF 안전 파싱, 50구절 메타데이터 및 무결성 검증
│   │   │   └── verses.ts                  # 빌드 타임 정적 번들 데이터 로드
│   │   ├── stt/                           # [모듈 2] ★ 핵심: Android 긴 문장 한국어 STT 엔진
│   │   │   ├── types.ts                   # SttEngine 인터페이스 (Adapter 패턴)
│   │   │   ├── platform.ts                # Android Chrome / 인앱 브라우저(카카오·네이버 등) 감지
│   │   │   ├── transcriptMerger.ts        # 3계층 버퍼 병합 & Android 중복 누적 제거(Overlap Dedup)
│   │   │   ├── stateMachine.ts            # idle → starting → listening → restarting → stopped / error
│   │   │   ├── wakeLock.ts                # 암송 중 스마트폰 화면 꺼짐 방지 (Screen Wake Lock API)
│   │   │   ├── adapters/
│   │   │   │   ├── webSpeechAdapter.ts    # 스마트폰 내장 Web Speech API 구현
│   │   │   │   └── mockAdapter.ts         # 자동 테스트·중단/중복 재현용 Mock 엔진
│   │   │   └── useLongKoreanStt.ts        # React Hook & Watchdog 자동 재연결 루프
│   │   ├── grader/                        # [모듈 3] ★ 핵심: 한국어 성경 암송 채점 엔진
│   │   │   ├── hangulJamo.ts              # 한글 자모(초성·중성·종성) 분해/결합
│   │   │   ├── phoneticNormalizer.ts      # 한국어 발음 근사 정규화 (ㅐ/ㅔ, ㅙ/ㅚ/ㅞ, 연음·끝소리)
│   │   │   ├── bibleConfusionDict.ts      # 50구절 개역개정 고어체 STT 오인식 보정 사전
│   │   │   └── alignmentGrader.ts         # 자모 Levenshtein + 어절 LCS 정렬, 88% 통과 판정
│   │   └── storage/                       # [모듈 4] 학습 진도 관리
│   │       └── progressStore.ts           # localStorage (현재 구절, 완료 목록, 최고 점수)
│   ├── app/
│   │   ├── page.tsx                       # 메인 암송 화면 (모바일 퍼스트)
│   │   ├── verses/page.tsx                # 50구절 목록 / 선택 / 진행률
│   │   └── stt-lab/page.tsx               # ★ Phase 1~2 실기기 STT·채점 진단 벤치
│   └── components/                        # UI 컴포넌트 (준비/암송/통과/재도전 상태 뷰)
└── tests/
    ├── unit/                              # 파서, STT 병합/상태머신, 채점기 유닛 테스트
    └── e2e/                               # Playwright 모바일(390x844) E2E 플로우 테스트
```

---

## 4. Android Chrome 긴 문장 한국어 STT 핵심 설계 (최우선 과제)

시편 1:1-3(166자) 등 30~45초 이상 소요되는 장문을 스마트폰에서 끊김·누락·중복 없이 인식하기 위해 다음 5가지 방어 구조를 코드 레벨로 고정한다.

### 4.1 3대 장애 요인 및 해결책

| 장애 요인 | Android Chrome 실제 증상 | 코드 레벨 해결책 |
|---|---|---|
| **1) 강제 세션 종료 (`onend`)** | `continuous: true`여도 1~3초 숨 고르기 또는 일정 시간 경과 시 OS가 `onend` 발생 후 마이크 중단 | `stateMachine`이 사용자 중지 의도(`manualStop`)가 아니면 **즉시 `restarting` 전이 후 자동 재시작** |
| **2) 중복 누적 버그** | `continuous: true` 모드에서 이전 확정 문장이 다음 `onresult`에 반복 포함됨 (`"사랑하는 자여 사랑하는 자여..."`) | **3계층 버퍼**(`committed` + `sessionFinal` + `interim`) 분리 + **접미사-접두사 겹침 제거(Overlap Deduplication)** 및 증분 중복 필터 적용 |
| **3) 재시작 공백 유실 & `InvalidStateError`** | `onend` 직후 즉시 `start()` 호출 시 예외 발생 또는 150~300ms 공백 동안 발화한 1~2음절 손실 | 재시작 전 상태 가드 + 짧은 백오프(80~150ms) + `InvalidStateError` 안전 재시도 + 채점기 LCS 정렬로 경계 음절 유실 내성 확보 |

### 4.2 실기기 최적 전략 확정 절차 (`/stt-lab`)
- `/stt-lab` 페이지에 **`continuous: true` + 중복 제거 모드**와 **`single-shot(continuous: false)` + 고속 재시작 모드** 두 가지를 전환할 수 있는 진단 스위치를 둔다.
- Phase 1 완료 후 Android Chrome 실기기에서 장문 5구절을 직접 테스트하여 **끊김/중복이 가장 적은 모드를 Android 기본값으로 확정**한다.

### 4.3 보조 안전장치
- **Screen Wake Lock API**: 암송 시작 시 `navigator.wakeLock.request('screen')` 호출, 중지/통과/페이지 이탈 시 반드시 `release()`하여 45초 이상 암송 중 화면 절전으로 마이크가 꺼지는 현상을 방지한다.
- **인앱 브라우저 감지**: 카카오톡, 네이버, 인스타그램 등 인앱 WebView 진입 시 상단에 *"정확한 음성인식을 위해 Chrome 브라우저로 열어주세요"* 배너와 외부 브라우저 열기 가이드를 표시한다.
- **오디오 세션 충돌 방지**: 통과 판정 또는 중지 직전에 **반드시 STT를 즉시 정지(`stop`)** 시켜 불필요한 추가 인식을 차단한다.

---

## 5. 암송 채점 알고리즘 및 결과 화면 유지 설계

### 5.1 본문 전용 다단계 정규화 파이프라인
1. **장절 제외 및 문장부호 제거**: 쉼표, 마침표, 줄바꿈, 여분의 공백을 정리하고 본문 텍스트만 비교 대상으로 삼는다. (사용자가 무의식적으로 앞부분에 장절을 말하고 본문을 이어 말하더라도, 원문 본문 어절 기준의 부분 정렬로 감점하지 않는다.)
2. **개역개정 고어체 혼동 사전 (`bibleConfusionDict.ts`)**: 50구절 전수 텍스트에서 추출한 STT 오인식 빈발 어휘를 정규화한다.
   - 예: `니가 / 내가 → 네가`, `보회사 → 보혜사`, `은텍 → 은택`, `성축 → 송축`, `공비 → 곤비`, `아니하시나이다 → 안위하시나이다`, `기름이 → 기림이`, `잘 됨같이 → 잘됨같이`, `새것이 → 새 것이` 등 (Phase 1 실기기 로그 기반으로 지속 보강)
3. **한국어 음운 근사 정규화 (`phoneticNormalizer.ts`)**: 발음상 혼동이 잦은 `ㅐ↔ㅔ`, `ㅙ↔ㅚ↔ㅞ`, `ㅒ↔ㅖ` 및 연음·받침 대표음 차이를 완화한다.
4. **자모 단위 편집 거리 + 어절 정렬 (`alignmentGrader.ts`)**:
   - 한글 음절을 초·중·종성 자모로 분해하여 음절 1자 오차보다 세밀한 발음 유사도를 계산한다.
   - 원문 어절 배열과 인식된 어절 배열을 LCS(최장 공통 부분 수열) 기반으로 정렬해 중간 재시작 공백으로 1~2음절이 빠져도 뒤이어 말한 문장이 정상 매칭되도록 한다.

### 5.2 판정 표시(`통과` / `한 번 더`) 및 수동 이동 원칙
- **내부 통과 조건 (모두 충족 시 `passed = true`)**:
  1. 본문 전체 기준 종합 유사도 `0.88` 이상
  2. 구절 후반부(마지막 2어절 및 본문 어절 커버리지 65% 이상) 도달 확인
- **화면 표시 원칙 (`%` 숫자 미표시)**:
  - 사용자 화면에는 몇 `%`인지 숫자를 일절 표시하지 않는다.
  - 채점 결과(`grade.verdictLabel`)에 따라 통과 기준 충족 시 **`통과`**, 미달 시 **`한 번 더`**만 명확하게 표시한다.
- **안정화 및 결과 화면 머무름 시퀀스 (자동 이동 금지)**:
  1. 통과 조건 충족 후 `interim` 텍스트 흔들림 방지를 위해 **0.6초 안정화(Debounce)** 확인 (이미 확정 `final` 텍스트만으로 충족 시 즉시 완료).
  2. **STT 엔진 즉시 정지** 및 `WakeLock` 해제.
  3. 화면에 **`통과`**(또는 미달 시 **`한 번 더`**) 판정 배지, 내가 말한 인식 결과, 원문 정오 비교(맞춤 초록 / 발음유사 노랑 / 누락·오답 빨강)를 고정 표시하고 **그 자리에 그대로 머무른다**.
  4. **사용자가 하단의 `[다음으로]` 버튼을 직접 누르기 전까지는 절대 자동으로 다음 구절로 넘어가지 않는다.** (`[다음으로]` 클릭 시 다음 구절의 **본문이 표시된 [준비 상태]**로 이동하며, `[다시 암송]` 클릭 시 현재 구절을 즉시 다시 암송한다.)

---

## 6. 화면(UI) 흐름 및 모바일 디자인 명세

스마트폰 한 손 조작(하단 Thumb-zone 중심)과 높은 본문 가독성에 집중하여 명확한 화면 상태를 제공한다.

1. **상태 1 — 준비 상태 (본문 표시)**
   - 상단: 완료 구절 수(`0 / 50 완료`), 구절 장절 제목(`요한삼서 1:2`), 구절 목록 이동 버튼.
   - 중앙: **성경 본문 전체를 크고 선명하게 표시** (눈으로 읽고 암송 준비).
   - 하단(Thumb-zone): 대형 **[암송 시작]** 버튼 (이전/다음 구절 이동 보조 버튼).
2. **상태 2 — 암송 상태 (본문 숨김 + 음성인식 전용)**
   - **[암송 시작]** 버튼 클릭 즉시 **본문이 화면에서 완전히 사라지고, 같은 카드 자리에 실시간 인식 텍스트가 나타난다**.
   - 중앙: 실시간 음성 파형 애니메이션, 상태 배지(`"듣고 있어요"` / `"이어 듣는 중"`), 실시간 인식 텍스트 및 진행 바 (`%` 숫자 미표시).
   - 하단: **[중지 및 채점]** 버튼 + **[초기화]** 버튼.
3. **상태 3 — 판정 완료 상태 (`통과` 또는 `한 번 더` 고정 · 자동 이동 없음)**
   - 중앙: 퍼센트 숫자 없이 **`통과`** (초록 강조) 또는 **`한 번 더`** (주황 강조) 판정 문구 표시 + 내가 말한 음성인식 결과 + 원문 정오 비교(**일치 초록 / 발음유사 노랑 / 누락·오답 빨강**).
   - 화면은 자동으로 넘어가지 않고 **그대로 머무른다**.
   - 하단: **[다시 암송]** 버튼 + **[다음으로]** 버튼 (`[다음으로]`를 눌렀을 때만 다음 구절의 상태 1로 이동).

- **PWA 지원**: `manifest.webmanifest` 및 모바일 viewport 메타 설정으로 Android Chrome "홈 화면에 추가" 시 앱처럼 실행 가능하게 한다.

---

## 7. 단계별 실행 로드맵 및 검증 게이트 (Phase 1 ~ Phase 4)

각 단계의 게이트(확인 기준)를 통과한 뒤 다음 단계로 진행한다.

### Phase 1. 기반 구축 + `bible`/`stt` 모듈 + `/stt-lab` & Vercel 1차 HTTPS 배포
- **작업 내용**:
  - Next.js + TypeScript + Tailwind + Vitest 초기 세팅
  - `modules/bible`: `조용기목사_성경암송_50구절.txt` 파싱 및 50구절 무결성 검증
  - `modules/stt`: 3계층 버퍼 병합기, 중복 제거기, 상태머신, WakeLock, `WebSpeechAdapter`, `MockAdapter` 구현
  - `/stt-lab` 실기기 진단 벤치 구현 (원시 이벤트 로그, 재시작 횟수, 경과 시간, 누적 텍스트 실시간 확인 및 복사)
  - STT 핵심 로직 Vitest 유닛 테스트 작성
  - **GitHub 초기 푸시 및 Vercel 1차 프리뷰 배포** *(로컬 HTTP에서는 스마트폰 마이크가 차단되므로 1단계에서 HTTPS 배포 필수)*
- **✅ 게이트 1 (사용자 실기기 확인)**:
  - Android Chrome으로 Vercel URL 접속 → `시편 1:1-3 (166자)` 등 최장 구절 5개를 실제로 말해보고 **중간 끊김이나 중복 누적 없이 끝까지 텍스트화되는지** 확인.

### Phase 2. 한국어 성경 암송 채점 엔진 (`modules/grader`) 구현 및 실측 튜닝
- **작업 내용**:
  - `hangulJamo`, `phoneticNormalizer`, `bibleConfusionDict`, `alignmentGrader` 구현
  - Phase 1에서 사용자 Android 기기로 수집한 실제 STT 오인식 로그를 테스트 픽스처로 반영하여 고어체 보정 사전 튜닝
  - 본문 기준 **88% 통과 판정** 및 경계값(87% 탈락 vs 88% 통과) 튜닝
  - `/stt-lab`에 실시간 채점 점수·단어별 하이라이트 연동 및 Vercel 재배포
- **✅ 게이트 2 (사용자 실기기 확인)**:
  - Android Chrome으로 암송 시 제대로 읽으면 88% 이상 통과하고, 일부러 절이나 문장을 빼먹으면 88% 미만으로 오답 처리되는지 체감 검증.

### Phase 3. 모바일 암송 본편 UI/UX 구현 & 디자인 확인
- **작업 내용**:
  - `modules/storage` (`localStorage` 진도/완료 저장) 구현
  - 메인 암송 페이지(`/`): **준비(본문 표시) → [암송 시작](본문 즉시 숨김 + STT) → 판정(`통과` / `한 번 더` 고정 표시, `[다음으로]` 클릭 시에만 다음 구절 이동)** 플로우 완성
  - 50구절 목록/선택 페이지(`/verses`), 인앱 브라우저 안내 배너, PWA 매니페스트 적용
  - Vercel 프리뷰 배포
- **✅ 게이트 3 (사용자 디자인·UX 확인)**:
  - Android Chrome에서 본문 가독성, [암송 시작] 클릭 시 본문 즉시 숨김 동작, `%` 없이 `통과` / `한 번 더` 표시, `[다음으로]` 수동 전환 UX 최종 확인.

### Phase 4. 자동화 테스트 완비 + GitHub Actions CI & 프로덕션 최종 배포
- **작업 내용**:
  - **Vitest** 전체 단위/통합/스트레스 테스트 보강 (`onend` 5회 연속 재시작, Android 중복 누적 방어, 50구절 전수 채점 정확도 검증)
  - **Playwright** 모바일 뷰포트(`390×844`) E2E 테스트 작성 (`MockSttAdapter` 주입으로 본문 표시 → [암송 시작] 숨김 → 발화 입력 → `통과` 표시 후 자동 이동 없이 대기 → `[다음으로]` 클릭 시 다음 구절 이동 검증)
  - **GitHub Actions CI** 워크플로우 구성 (`typecheck` → `lint` → `vitest` → `playwright` → `next build`)
  - **Vercel 프로덕션 최종 배포** 및 릴리스 검증
- **✅ 게이트 4 (최종 완료)**:
  - 모든 자동 테스트 통과 리포트, GitHub 저장소 및 Vercel 프로덕션 URL 최종 검수 완료.

---

## 8. 테스트 전략 및 품질 검증 체크리스트

| 계층 | 도구 | 필수 검증 시나리오 |
|---|---|---|
| **성경 파서 테스트** | Vitest | 50구절 전체 파싱 성공, 번호(`1~50`)·장절·본문 누락 없음, `CRLF`/`LF` 줄바꿈 무결성 |
| **STT 엔진 스트레스 테스트** | Vitest + `MockAdapter` | ① 45초 장문 중 `onend` 5회 발생 시 누락 없이 누적 병합<br>② Android 중복 누적(`"A"`, `"A B"`, `"A B C"`) 시 중복 제거<br>③ `InvalidStateError` / `no-speech` 에러 발생 시 자동 복구<br>④ 사용자 수동 중지(`stop`) 시 재시작 루프 즉시 종료 |
| **채점 엔진 정확도 테스트** | Vitest | ① 50구절 정문 입력 시 100% 통과<br>② 고어 오인식(`보혜사→보회사`, `네가→니가`, `은택→은텍`) 포함 시 88%+ 통과<br>③ 앞부분에 장절("요한삼서 1장 2절...")을 붙여서 말해도 본문 정확 시 통과<br>④ 20~30% 누락 또는 엉뚱한 구절 발화 시 88% 미만 불합격 |
| **모바일 E2E 테스트** | Playwright (`390×844`) | 준비 화면 본문 노출 확인 → **[암송 시작]** 클릭 시 본문 DOM 숨김/제거 확인 → Mock STT 통과 발화 주입 → **`통과`** 표시 및 자동 이동 없이 화면 유지 확인 → **`[다음으로]`** 클릭 시 다음 구절 본문 노출 확인 |

---

## 9. 개발·배포 시 핵심 주의사항 체크리스트

- [x] **HTTPS 환경 검증 원칙**: 마이크 API는 `localhost` 또는 `HTTPS`에서만 동작하므로 로컬 IP(`192.168.x.x`) 테스트에 시간 낭비하지 않고 Phase 1부터 Vercel HTTPS URL로 실기기 테스트한다.
- [x] **인앱 브라우저 대응**: 카톡/네이버 등 인앱 브라우저 접속 시 Web Speech API 미작동 문제를 즉시 안내한다.
- [x] **완료 직전 STT 선종료**: 통과 또는 중지 판정 직전에 반드시 STT 세션을 먼저 종료해 불필요한 추가 인식을 차단한다.
- [x] **WakeLock 누수 방지**: 컴포넌트 언마운트, 탭 백그라운드 전환(`visibilitychange`), 암송 중지 시 WakeLock을 깔끔히 해제하고 재진입 시 안전하게 재획득한다.
- [x] **정적 번들링**: `data/조용기목사_성경암송_50구절.txt`는 빌드 시 검증된 데이터로 번들링하여 Vercel 서버리스 환경에서 파일 시스템 경로 오류가 나지 않게 한다.

---

## 10. [인수인계] 1단계(기능 모듈) 완료 현황 및 2단계(본편 UI) 연결 명세

> **안전 복구 지점**: Git 태그 **`v0.3`** (커밋 `ef2e8ed`) / 최신 채점 라벨·수동 이동 반영 **`v0.4`**

### 10.1 수정 금지 보호 대상 (1단계 검증 완료 파일)
2단계(본편 UI) 작업 시 아래 핵심 모듈과 실험실, 기존 유닛 테스트는 임의로 변경하거나 깨뜨리지 않는다:
- `src/modules/bible/*` (`parser.ts`, `verses.json`, `index.ts`)
- `src/modules/stt/*` (`controller.ts`, `transcriptMerger.ts`, `platform.ts`, `wakeLock.ts`, `useLongKoreanStt.ts`, `adapters/*`)
- `src/modules/grader/*` (`hangulJamo.ts`, `phoneticNormalizer.ts`, `bibleConfusionDict.ts`, `passStabilizer.ts`, `alignmentGrader.ts`, `index.ts`)
- `src/app/stt-lab/*` (`SttLab.tsx`, `page.tsx` — 진단용으로 그대로 유지)
- `tests/unit/*` (전체 유닛 테스트 통과 유지)

### 10.2 2단계 UI에서 그대로 import할 모듈·함수·타입 명세

1. **성경 구절 데이터 (`@/modules/bible`)**
   - `verses: readonly Verse[]` (총 50구절, `id: 1..50`)
   - `getVerseById(id: number): Verse | undefined`
   - `Verse` 구조: `{ id: number; reference: string; book: string; chapter: number; verseRange: string; text: string }`
2. **긴 문장 한국어 STT 훅 & 플랫폼 감지 (`@/modules/stt/useLongKoreanStt`, `@/modules/stt/platform`)**
   - `useLongKoreanStt({ mode, factory?, onLog? })` → 반환값 `{ snapshot, supported, start, stop, reset }`
     - `snapshot: SttSnapshot`: `{ status, transcript, finalText, interimText, restarts, error, startedAt }`
   - `detectPlatform(navigator.userAgent)`, `detectSpeechSupport()`, `recommendedMode(platform)`
3. **암송 채점기 및 판정 라벨 (`@/modules/grader`)**
   - `VERDICT_PASS` (`"통과"`), `VERDICT_RETRY` (`"한 번 더"`), `type VerdictLabel = "통과" | "한 번 더"`
   - `PASS_THRESHOLD` (`0.88` — 내부 판정용 상수이며 화면에 `88%` 등의 숫자로 노출하지 않음)
   - `gradeRecitation(referenceText: string, hypothesisText: string): GradeResult`
     - `GradeResult`:
       - `passed: boolean` (`true`면 통과, `false`면 미달)
       - **`verdictLabel: "통과" | "한 번 더"`** ← **UI에서는 `%` 점수 대신 반드시 이 값만 표시할 것**
       - `score: number` (내부 계산용 `0~1`, UI 미표시)
       - `reachedEnd: boolean`, `progress: number`, `words: WordResult[]`, `normalizedHypothesis: string`
     - `WordResult`: `{ text: string; status: "correct" | "similar" | "wrong" | "missing" }`
   - `PassStabilizer` (`new PassStabilizer(600)` — `update(passing, now, { final })`)

### 10.3 필수 UI 동작 규칙 (최신 변경사항 확정본)
1. **체크박스 일절 사용 금지**: 본문 보기 토글 등 체크박스를 두지 않는다. 구절 진입·선택 시 자동으로 성경 본문이 바로 표시되어야 한다.
2. **단일 카드 전환**:
   - **준비 상태(`ready`)**: 구절 제목(`verse.reference`)과 성경 본문(`verse.text`)을 크고 가독성 높게 표시.
   - **암송 상태(`recording`)**: **[암송 시작]** 버튼 터치 즉시 본문이 사라지고, **바로 그 본문이 있던 같은 카드 자리**에 실시간 음성인식 텍스트(`finalText` + `interimText`)와 진행 바(퍼센트 숫자 없이 바만 표시), 마이크 상태를 표시한다.
3. **퍼센트(`%`) 숫자 전면 미표시 → `통과` / `한 번 더` 표시**:
   - 메인 암송 화면(`RecitationApp.tsx`, `RecitationCards.tsx`)과 50구절 목록(`VersesList.tsx`) 어디에도 `92%`, `최고 85%`, `통과 기준 88%`, `진행률 60%` 같은 **`%` 숫자를 표시하지 않는다**.
   - 채점 결과 화면에서는 `evaluation.grade.verdictLabel` 값을 사용해 통과 기준 충족 시 **`통과`**, 미달 시 **`한 번 더`**만 크고 명확하게 표시한다.
   - 구절 상태 배지나 50구절 목록에서도 점수가 아닌 **`통과`**(또는 완료 체크) / 미완료 상태만 깔끔하게 표시한다.
4. **자동 이동 금지 — `[다음으로]` 버튼을 누르기 전까지 그대로 머무름**:
   - 통과(`passed === true`)하더라도 1.5초 타이머 등으로 자동 이동하지 않고 **현재 결과 화면에 그대로 머무른다** (`AUTO_ADVANCE_MS`, 카운트다운 타이머, `머무르기` 버튼 모두 제거).
   - 채점 완료(`stage === "result"`) 상태의 하단 고정 버튼은 통과/미달 관계없이 **[다시 암송]** 과 **[다음으로]** (마지막 50번 구절일 때는 **[50구절 목록]**) 두 개로 통일하며, **사용자가 직접 `[다음으로]`를 눌렀을 때만** 다음 구절(`id + 1`)의 준비 상태(본문 표시)로 넘어간다.


