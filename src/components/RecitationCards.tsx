"use client";

import type { Verse } from "@/modules/bible";
import type { GradeResult, WordStatus } from "@/modules/grader";
import { PASS_THRESHOLD } from "@/modules/grader";
import type { SttStatus } from "@/modules/stt/types";
import { CheckIcon } from "./Icons";

const STATUS_LABEL: Record<SttStatus, string> = {
  idle: "대기",
  starting: "마이크 준비 중",
  listening: "듣고 있어요",
  restarting: "이어 듣는 중",
  stopped: "채점 완료",
  error: "오류",
};

const WORD_STYLE: Record<WordStatus, string> = {
  correct: "text-[#059669] font-medium",
  similar: "text-[#B45309] underline decoration-dotted underline-offset-4 font-medium",
  wrong: "text-[#DC2626] line-through",
  missing: "text-[#DC2626] bg-[#FEE2E2]/80 rounded px-1 py-0.5",
};

const ERROR_HELP: Record<string, string> = {
  "not-allowed": "마이크 권한이 거부되었습니다. 주소창 왼쪽 아이콘 → 권한 → 마이크 허용 후 다시 시도해 주세요.",
  "service-not-allowed": "브라우저가 음성인식 서비스를 허용하지 않습니다. Android Chrome 브라우저에서 열어주세요.",
  "audio-capture": "마이크를 사용할 수 없습니다. 다른 앱이 마이크를 사용 중인지 확인해 주세요.",
  "language-not-supported": "이 기기에서 한국어 음성인식을 지원하지 않습니다.",
  "restart-loop": "음성이 감지되지 않아 종료되었습니다. 마이크 가까이에서 다시 암송해 주세요.",
};

const WAVE_HEIGHTS = [10, 20, 28, 16, 26, 32, 18, 24, 14, 22, 12];

export interface LockedEvaluation {
  attemptId: number;
  verseId: number;
  transcript: string;
  grade: GradeResult;
  elapsedSec: number;
  restarts: number;
}

interface ReadyOrRecordingCardProps {
  stage: "ready" | "recording";
  verse: Verse;
  status: SttStatus;
  finalPart: string;
  interimPart: string;
  progressRatio: number;
  restarts: number;
}

/** 단일 메인 카드: 준비(본문 표시) ↔ 암송(본문 DOM 제거 후 같은 자리에 실시간 음성인식 표시) */
export function ReadyOrRecordingCard({
  stage,
  verse,
  status,
  finalPart,
  interimPart,
  progressRatio,
  restarts,
}: ReadyOrRecordingCardProps) {
  const pct = Math.min(100, Math.max(0, Math.round(progressRatio * 100)));

  return (
    <section
      data-stage={stage}
      className={`rounded-3xl bg-white p-6 shadow-[0_4px_20px_rgba(28,25,23,0.06)] transition-colors ${
        stage === "recording" ? "border-2 border-[#059669]" : "border border-[#E7E2D8]"
      }`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight text-[#1E4D3B]">{verse.reference}</h2>

        {stage === "ready" ? (
          <span className="rounded-full bg-[#F2EFE9] px-3 py-1 text-xs font-medium text-[#57534E]">본문 읽기</span>
        ) : (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F4EE] px-3 py-1 text-xs font-bold text-[#1E4D3B]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#059669]" />
              {STATUS_LABEL[status]}
            </span>
            {restarts > 0 && <span className="text-xs text-[#A8A29E]">이어듣기 {restarts}</span>}
          </div>
        )}
      </div>

      {stage === "ready" ? (
        <>
          <div className="mb-5 h-px w-full bg-[#F2EFE9]" />
          <p data-testid="verse-text" className="min-h-36 text-[22px] font-medium leading-[1.78] tracking-[-0.01em] text-[#1C1917]">
            {verse.text}
          </p>
          <p className="mt-6 text-[13px] leading-relaxed text-[#A8A29E]">
            본문을 눈에 익힌 뒤 아래 <span className="font-semibold text-[#57534E]">암송 시작</span>을 누르면 본문이 숨겨지고 음성인식이 시작됩니다.
          </p>
        </>
      ) : (
        <>
          <div className="min-h-40 rounded-2xl bg-[#FAF8F4] p-4.5">
            {finalPart || interimPart ? (
              <p data-testid="live-transcript" className="text-[20px] font-medium leading-[1.72] text-[#1C1917]">
                <span>{finalPart}</span>
                {interimPart && <span className="text-[#0369A1]"> {interimPart}</span>}
                <span className="ml-1 inline-block h-5 w-0.5 animate-pulse bg-[#059669] align-middle" />
              </p>
            ) : (
              <p className="text-base leading-relaxed text-[#A8A29E]">듣고 있습니다. 말씀을 또박또박 암송해 주세요...</p>
            )}

            <div className="mt-5 flex h-8 items-center gap-1" aria-hidden="true">
              {WAVE_HEIGHTS.map((h, i) => (
                <span
                  key={i}
                  className="animate-bm-wave w-1 rounded-full bg-[#059669]/75"
                  style={{
                    height: `${h}px`,
                    animationDelay: `${(i % 5) * 0.14}s`,
                  }}
                />
              ))}
            </div>
          </div>

          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-[#57534E]">암송 진행률</span>
              <span className="font-bold text-[#059669]">{pct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#F2EFE9]">
              <div
                className="h-full rounded-full bg-[#059669] transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </>
      )}
    </section>
  );
}

interface PassedResultViewProps {
  verse: Verse;
  nextVerse: Verse | undefined;
  evaluation: LockedEvaluation;
  countdownActive: boolean;
  countdownRemainingMs: number;
  autoAdvanceMs: number;
  completedCount: number;
  totalVerses: number;
}

export function PassedResultView({
  verse,
  nextVerse,
  evaluation,
  countdownActive,
  countdownRemainingMs,
  autoAdvanceMs,
  completedCount,
  totalVerses,
}: PassedResultViewProps) {
  const scorePct = Math.round(evaluation.grade.score * 1000) / 10;
  const elapsedRatio = Math.min(1, Math.max(0, 1 - countdownRemainingMs / autoAdvanceMs));
  const secondsLeft = Math.max(0, countdownRemainingMs / 1000).toFixed(1);
  const isAllDone = completedCount >= totalVerses;

  return (
    <div className="space-y-4">
      <section
        data-testid="pass-card"
        className="rounded-3xl border-2 border-[#059669] bg-white px-6 pb-6 pt-7 text-center shadow-[0_4px_20px_rgba(28,25,23,0.06)]"
      >
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#E8F4EE] text-[#059669]">
          <CheckIcon className="h-7 w-7" />
        </div>

        <p className="text-sm font-bold text-[#1E4D3B]">{verse.reference}</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#1C1917]">암송 통과!</h2>

        <div className="mt-3 flex items-baseline justify-center gap-1.5">
          <span className="text-5xl font-extrabold tracking-tight text-[#059669]">{scorePct}%</span>
          <span className="text-sm font-medium text-[#57534E]">/ 기준 {PASS_THRESHOLD * 100}%</span>
        </div>

        {nextVerse ? (
          countdownActive ? (
            <div className="mt-5 rounded-2xl bg-[#E8F4EE] px-4 py-3.5">
              <p className="text-[13px] font-bold text-[#1E4D3B]">
                {secondsLeft}초 후 다음 구절({nextVerse.reference})로 이동합니다
              </p>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white">
                <div
                  className="h-full rounded-full bg-[#059669] transition-[width] duration-75 ease-linear"
                  style={{ width: `${Math.round(elapsedRatio * 100)}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm font-medium text-[#57534E]">자동 이동을 멈췄습니다. 원문을 확인한 뒤 이동해 주세요.</p>
          )
        ) : (
          <div className="mt-5 rounded-2xl bg-[#E8F4EE] px-4 py-4">
            <p className="text-sm font-bold text-[#1E4D3B]">
              {isAllDone ? "50구절 전체 암송을 완주하셨습니다!" : "마지막 50번 구절을 통과했습니다!"}
            </p>
            <p className="mt-1 text-xs text-[#57534E]">
              현재 {completedCount} / {totalVerses}구절 완료
            </p>
          </div>
        )}
      </section>

      <SpokenAndDiffCards evaluation={evaluation} />
    </div>
  );
}

interface RetryResultViewProps {
  verse: Verse;
  evaluation: LockedEvaluation;
  errorCode: string | null;
}

export function RetryResultView({ verse, evaluation, errorCode }: RetryResultViewProps) {
  const scorePct = Math.round(evaluation.grade.score * 1000) / 10;

  return (
    <div className="space-y-3.5">
      <section
        data-testid="retry-card"
        className="rounded-3xl border-[1.5px] border-[#B45309]/70 bg-white p-5 shadow-[0_4px_20px_rgba(28,25,23,0.06)]"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[13px] font-bold text-[#57534E]">{verse.reference} 채점 결과</span>
          <span className="rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-bold text-[#B45309]">재도전 필요</span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-[42px] font-extrabold leading-none tracking-tight text-[#1C1917]">{scorePct}%</span>
            <span className="text-sm font-medium text-[#57534E]">/ 통과 기준 {PASS_THRESHOLD * 100}%</span>
          </div>
          <span className="text-xs text-[#A8A29E]">{evaluation.elapsedSec.toFixed(1)}초</span>
        </div>

        {errorCode && !evaluation.transcript && (
          <p className="mt-3.5 rounded-2xl bg-[#FEE2E2]/80 p-3.5 text-sm leading-relaxed text-[#991B1B]">
            {ERROR_HELP[errorCode] ?? `음성인식 오류: ${errorCode}`}
          </p>
        )}
      </section>

      <SpokenAndDiffCards evaluation={evaluation} />
    </div>
  );
}

function SpokenAndDiffCards({ evaluation }: { evaluation: LockedEvaluation }) {
  return (
    <>
      <section className="rounded-2xl border border-[#E7E2D8] bg-white p-4.5">
        <p className="mb-1.5 text-xs font-bold text-[#57534E]">내가 말한 음성인식 결과</p>
        <p data-testid="locked-transcript" className="text-[16px] leading-relaxed text-[#1C1917]">
          {evaluation.transcript || <span className="text-[#A8A29E]">인식된 음성이 없습니다.</span>}
        </p>
      </section>

      <section className="rounded-2xl border border-[#E7E2D8] bg-white p-4.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-[#57534E]">원문 비교</p>
          <div className="flex items-center gap-2.5 text-[11px] font-medium">
            <span className="text-[#059669]">● 일치</span>
            <span className="text-[#B45309]">● 발음유사</span>
            <span className="text-[#DC2626]">● 누락/오답</span>
          </div>
        </div>
        <p data-testid="word-diff" className="text-[17px] leading-[1.82]">
          {evaluation.grade.words.map((w, i) => (
            <span key={i} className={WORD_STYLE[w.status]}>
              {w.text}{" "}
            </span>
          ))}
        </p>
      </section>
    </>
  );
}
