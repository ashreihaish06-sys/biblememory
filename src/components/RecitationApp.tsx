"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { verses } from "@/modules/bible";
import { gradeRecitation, PassStabilizer, VERDICT_PASS } from "@/modules/grader";
import {
  detectPlatform,
  detectSpeechSupport,
  recommendedMode,
  type PlatformInfo,
  type SpeechSupport,
} from "@/modules/stt/platform";
import type { SttMode } from "@/modules/stt/types";
import { useLongKoreanStt } from "@/modules/stt/useLongKoreanStt";
import {
  findVerseInList,
  loadCustomVerses,
  mergeVerses,
  type CustomVerse,
} from "@/modules/storage/customVersesStore";
import {
  createDefaultProgress,
  loadProgress,
  recordAttempt,
  setCurrentVerse,
  type ProgressState,
} from "@/modules/storage/progressStore";
import { EnvironmentBanner } from "./EnvironmentBanner";
import {
  BookIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListIcon,
  MicIcon,
  RefreshIcon,
  StopIcon,
} from "./Icons";
import {
  PassedResultView,
  ReadyOrRecordingCard,
  RetryResultView,
  type LockedEvaluation,
} from "./RecitationCards";

function parseVerseParam(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return null;
  return n;
}

export default function RecitationApp() {
  const searchParams = useSearchParams();
  const urlVerseId = parseVerseParam(searchParams.get("v"));

  const [customVerses, setCustomVerses] = useState<CustomVerse[]>([]);
  const [progress, setProgress] = useState<ProgressState>(createDefaultProgress);
  const [verseId, setVerseId] = useState<number>(() =>
    urlVerseId !== null && urlVerseId <= verses.length ? urlVerseId : 1,
  );
  const [mode, setMode] = useState<SttMode>("continuous");
  const [platform, setPlatform] = useState<PlatformInfo | null>(null);
  const [support, setSupport] = useState<SpeechSupport | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [lockedResult, setLockedResult] = useState<LockedEvaluation | null>(null);

  const attemptIdRef = useRef(0);
  const stabilizer = useRef(new PassStabilizer(600));
  const bestTranscriptRef = useRef("");
  const lastRecordedKeyRef = useRef("");

  // 마운트 시 1회 플랫폼·음성인식 지원 여부 감지
  useEffect(() => {
    const p = detectPlatform(navigator.userAgent);
    setPlatform(p);
    setSupport(detectSpeechSupport());
    setMode(recommendedMode(p));
  }, []);

  // localStorage 사용자 추가 구절 및 진도 복원 (?v= 쿼리가 유효하면 우선 적용)
  useEffect(() => {
    const loadedCustom = loadCustomVerses();
    const merged = mergeVerses(loadedCustom);
    setCustomVerses(loadedCustom);

    const loaded = loadProgress();
    if (urlVerseId !== null && merged.some((v) => v.id === urlVerseId)) {
      const updated = setCurrentVerse(loaded, urlVerseId);
      setProgress(updated);
      setVerseId(urlVerseId);
    } else {
      const validId = merged.some((v) => v.id === loaded.currentVerseId)
        ? loaded.currentVerseId
        : 1;
      const updated = validId !== loaded.currentVerseId ? setCurrentVerse(loaded, validId) : loaded;
      setProgress(updated);
      setVerseId(validId);
    }
  }, [urlVerseId]);

  const allVerses = useMemo(() => mergeVerses(customVerses), [customVerses]);
  const totalVersesCount = allVerses.length;
  const currentIndex = useMemo(() => {
    const idx = allVerses.findIndex((v) => v.id === verseId);
    return idx >= 0 ? idx : 0;
  }, [allVerses, verseId]);

  const verse = allVerses[currentIndex] ?? allVerses[0];
  const { snapshot, supported, start, stop, reset } = useLongKoreanStt({
    mode,
    referenceText: verse.text,
  });
  const verseOrder = currentIndex + 1;
  const prevVerse = currentIndex > 0 ? allVerses[currentIndex - 1] : undefined;
  const nextVerse = currentIndex < totalVersesCount - 1 ? allVerses[currentIndex + 1] : undefined;
  const active = snapshot.status === "starting" || snapshot.status === "listening" || snapshot.status === "restarting";

  // 인식 도중 비어있지 않은 최신 텍스트를 항상 보존 (SttLab v0.3 검증 패턴)
  if (snapshot.transcript.trim().length > 0) {
    if (
      snapshot.transcript.length >= bestTranscriptRef.current.length ||
      snapshot.finalText.length >= bestTranscriptRef.current.length
    ) {
      bestTranscriptRef.current = snapshot.transcript;
    }
  }
  const effectiveTranscript = snapshot.transcript.trim() ? snapshot.transcript : bestTranscriptRef.current;

  const liveGrade = useMemo(
    () => gradeRecitation(verse.text, effectiveTranscript),
    [verse.text, effectiveTranscript],
  );

  const elapsedLive = snapshot.startedAt ? Math.max(0, (now - snapshot.startedAt) / 1000) : 0;

  // 채점 결과를 고정(영구 보존)하는 함수: 재시작/구절 이동 전까지 절대 사라지지 않음
  const lockCurrentEvaluation = useCallback(() => {
    const text = snapshot.transcript.trim() ? snapshot.transcript : bestTranscriptRef.current;
    const g = gradeRecitation(verse.text, text);
    const elapsedSec = snapshot.startedAt ? Math.max(0, (Date.now() - snapshot.startedAt) / 1000) : 0;
    const currentAttempt = attemptIdRef.current;

    setLockedResult((prev) => {
      if (
        prev &&
        prev.attemptId === currentAttempt &&
        prev.verseId === verse.id &&
        prev.transcript.length > text.length &&
        prev.grade.score >= g.score
      ) {
        return prev;
      }
      return {
        attemptId: currentAttempt,
        verseId: verse.id,
        transcript: text,
        grade: g,
        elapsedSec: prev && prev.attemptId === currentAttempt ? Math.max(prev.elapsedSec, elapsedSec) : elapsedSec,
        restarts: Math.max(prev && prev.attemptId === currentAttempt ? prev.restarts : 0, snapshot.restarts),
      };
    });
  }, [snapshot.restarts, snapshot.startedAt, snapshot.transcript, verse.id, verse.text]);

  // 구절 전환 (사용자가 직접 버튼을 눌렀을 때만 이동, 항상 본문 표시 준비 상태)
  const selectVerse = useCallback(
    (targetId: number) => {
      const target = findVerseInList(allVerses, targetId);
      if (!target) return;
      stop();
      reset();
      bestTranscriptRef.current = "";
      stabilizer.current.reset();
      setLockedResult(null);
      setVerseId(target.id);
      setProgress((prev) => setCurrentVerse(prev, target.id));
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/?v=${target.id}`);
      }
    },
    [allVerses, reset, stop],
  );

  // 경과 시간 표시 타이머
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [active]);

  // 1) 통과 조건 도달 시 0.6초 안정화(확정 텍스트면 즉시) 후 STT 종료 및 결과 고정 (자동 이동 없음)
  useEffect(() => {
    if (!active) return;
    const isFinal = snapshot.interimText === "";
    const finishPass = () => {
      stop();
      lockCurrentEvaluation();
    };
    if (stabilizer.current.update(liveGrade.passed, Date.now(), { final: isFinal })) {
      finishPass();
      return;
    }
    if (liveGrade.passed) {
      const t = setTimeout(() => {
        if (stabilizer.current.update(true, Date.now())) finishPass();
      }, 650);
      return () => clearTimeout(t);
    }
  }, [active, liveGrade.passed, lockCurrentEvaluation, snapshot.interimText, stop]);

  // 2) 미달이더라도 구절 끝부분(reachedEnd)까지 말하고 2초간 추가 발화가 없으면 자동 종료 및 결과 고정
  useEffect(() => {
    if (!active || !liveGrade.reachedEnd || liveGrade.passed) return;
    const t = setTimeout(() => {
      stop();
      lockCurrentEvaluation();
    }, 2000);
    return () => clearTimeout(t);
  }, [active, effectiveTranscript, liveGrade.passed, liveGrade.reachedEnd, lockCurrentEvaluation, stop]);

  // 3) 수동 중지, 침묵 종료, 늦은 flush 도착 시 결과 고정/갱신
  useEffect(() => {
    if (snapshot.status === "stopped" || (snapshot.status === "error" && effectiveTranscript.trim().length > 0)) {
      lockCurrentEvaluation();
    }
  }, [effectiveTranscript, lockCurrentEvaluation, snapshot.status]);

  // 4) 결과가 고정되면 localStorage 진도(완료 목록) 저장
  useEffect(() => {
    if (!lockedResult) return;
    if (!lockedResult.transcript.trim() && !lockedResult.grade.passed) return;
    const key = `${lockedResult.attemptId}:${lockedResult.verseId}:${lockedResult.grade.score}:${lockedResult.grade.passed}`;
    if (lastRecordedKeyRef.current === key) return;
    lastRecordedKeyRef.current = key;
    setProgress((prev) =>
      recordAttempt(prev, lockedResult.verseId, lockedResult.grade.score, lockedResult.grade.passed),
    );
  }, [lockedResult]);

  // 화면 단계: ready(본문 표시) → recording(본문 숨김 + STT) → result(통과/한 번 더 고정 표시, 수동 이동)
  const stage: "ready" | "recording" | "result" = active
    ? "recording"
    : lockedResult !== null || snapshot.status === "stopped" || snapshot.status === "error"
      ? "result"
      : "ready";

  const finalEval: LockedEvaluation = lockedResult ?? {
    attemptId: attemptIdRef.current,
    verseId: verse.id,
    transcript: effectiveTranscript,
    grade: liveGrade,
    elapsedSec: elapsedLive,
    restarts: snapshot.restarts,
  };

  const handleStart = () => {
    attemptIdRef.current += 1;
    setLockedResult(null);
    bestTranscriptRef.current = "";
    stabilizer.current.reset();
    setNow(Date.now());
    start();
  };

  const handleStop = () => {
    stop();
    lockCurrentEvaluation();
  };

  const handleReset = () => {
    reset();
    setLockedResult(null);
    bestTranscriptRef.current = "";
    stabilizer.current.reset();
  };

  const validIdSet = useMemo(() => new Set(allVerses.map((v) => v.id)), [allVerses]);
  const completedCount = useMemo(
    () => progress.completedIds.filter((id) => validIdSet.has(id)).length,
    [progress.completedIds, validIdSet],
  );
  const isCurrentCompleted = progress.completedIds.includes(verse.id);
  const overallBarWidth = totalVersesCount > 0 ? Math.round((completedCount / totalVersesCount) * 100) : 0;

  const finalPart = snapshot.finalText || (!snapshot.interimText ? effectiveTranscript : "");
  const interimPart = snapshot.interimText;

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-[#FAF8F4]">
      {/* 상단 고정 헤더 & 전체 진도 바 */}
      <header className="sticky top-0 z-10 bg-[#FAF8F4]/95 px-5 pb-3 pt-4 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookIcon className="h-[18px] w-[18px] text-[#1E4D3B]" />
            <h1 className="text-[17px] font-bold tracking-tight text-[#1C1917]">성경 암송</h1>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#E8F4EE] px-2.5 py-1 text-xs font-bold text-[#1E4D3B]">
              {completedCount} / {totalVersesCount} 완료
            </span>
            <Link
              href="/verses"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E2D8] bg-white px-3 py-1 text-xs font-semibold text-[#1C1917] active:scale-[0.98]"
            >
              <ListIcon className="h-3.5 w-3.5" />
              {totalVersesCount}구절
            </Link>
          </div>
        </div>

        <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#F2EFE9]">
          <div
            className="h-full rounded-full bg-[#1E4D3B] transition-all duration-300"
            style={{ width: `${overallBarWidth}%` }}
          />
        </div>
      </header>

      {/* 메인 본문 영역 */}
      <main className="flex-1 px-5 pb-32 pt-2">
        <EnvironmentBanner platform={platform} support={support} supported={supported} />

        {/* 구절 메타 정보 줄 */}
        <div className="mb-3 flex items-center justify-between gap-2 text-[13px]">
          <span className={`font-medium ${stage === "recording" ? "text-[#059669]" : "text-[#57534E]"}`}>
            {stage === "recording"
              ? `${verseOrder}번 구절 · 본문 숨김 상태`
              : `${verseOrder}번 구절 · 전체 ${totalVersesCount}구절 중`}
          </span>

          {stage === "recording" ? (
            <span className="font-bold tabular-nums text-[#57534E]">{elapsedLive.toFixed(1)}초</span>
          ) : isCurrentCompleted ? (
            <span className="rounded-full bg-[#E8F4EE] px-2.5 py-0.5 text-[11px] font-bold text-[#1E4D3B]">
              {VERDICT_PASS}
            </span>
          ) : null}
        </div>

        {/* 상태별 핵심 카드 영역 */}
        {(stage === "ready" || stage === "recording") && (
          <ReadyOrRecordingCard
            stage={stage}
            verse={verse}
            status={snapshot.status}
            finalPart={finalPart}
            interimPart={interimPart}
            progressRatio={liveGrade.progress}
            restarts={snapshot.restarts}
          />
        )}

        {stage === "result" && finalEval.grade.passed && (
          <PassedResultView
            verse={verse}
            nextVerse={nextVerse}
            evaluation={finalEval}
            completedCount={completedCount}
            totalVerses={totalVersesCount}
          />
        )}

        {stage === "result" && !finalEval.grade.passed && (
          <RetryResultView verse={verse} evaluation={finalEval} errorCode={snapshot.error} />
        )}
      </main>

      {/* 하단 한 손 조작(Thumb-zone) 고정 액션 바 */}
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E7E2D8] bg-white/95 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3.5 backdrop-blur">
        <div className="mx-auto flex max-w-md items-center gap-2.5">
          {stage === "ready" && (
            <>
              <button
                type="button"
                aria-label="이전 구절"
                disabled={!prevVerse}
                onClick={() => prevVerse && selectVerse(prevVerse.id)}
                className="flex h-[54px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[#F2EFE9] text-[#1C1917] active:scale-[0.97] disabled:opacity-35"
              >
                <ChevronLeftIcon className="h-5 w-5" />
              </button>

              <button
                type="button"
                disabled={!supported}
                onClick={handleStart}
                className="flex h-[54px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1E4D3B] px-5 text-base font-bold text-white shadow-sm active:scale-[0.98] disabled:opacity-40"
              >
                <MicIcon className="h-5 w-5" />
                암송 시작
              </button>

              <button
                type="button"
                aria-label="다음 구절"
                disabled={!nextVerse}
                onClick={() => nextVerse && selectVerse(nextVerse.id)}
                className="flex h-[54px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[#F2EFE9] text-[#1C1917] active:scale-[0.97] disabled:opacity-35"
              >
                <ChevronRightIcon className="h-5 w-5" />
              </button>
            </>
          )}

          {stage === "recording" && (
            <>
              <button
                type="button"
                onClick={handleStop}
                className="flex h-[54px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#DC2626] px-5 text-base font-bold text-white shadow-sm active:scale-[0.98]"
              >
                <StopIcon className="h-4 w-4" />
                중지 및 채점
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="flex h-[54px] shrink-0 items-center justify-center rounded-2xl bg-[#F2EFE9] px-5 text-[15px] font-bold text-[#1C1917] active:scale-[0.98]"
              >
                초기화
              </button>
            </>
          )}

          {stage === "result" && (
            <>
              <button
                type="button"
                disabled={!supported}
                onClick={handleStart}
                className={`flex h-[54px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 text-base font-bold active:scale-[0.98] disabled:opacity-40 ${
                  finalEval.grade.passed
                    ? "bg-[#F2EFE9] text-[#1C1917]"
                    : "bg-[#1E4D3B] text-white shadow-sm"
                }`}
              >
                <RefreshIcon className="h-[18px] w-[18px]" />
                다시 암송
              </button>
              {nextVerse ? (
                <button
                  type="button"
                  onClick={() => selectVerse(nextVerse.id)}
                  className={`flex h-[54px] flex-1 items-center justify-center gap-1.5 rounded-2xl px-5 text-base font-bold active:scale-[0.98] ${
                    finalEval.grade.passed
                      ? "bg-[#1E4D3B] text-white shadow-sm"
                      : "bg-[#F2EFE9] text-[#1C1917]"
                  }`}
                >
                  다음으로
                  <ChevronRightIcon className="h-5 w-5" />
                </button>
              ) : (
                <Link
                  href="/verses"
                  className={`flex h-[54px] flex-1 items-center justify-center rounded-2xl px-5 text-base font-bold active:scale-[0.98] ${
                    finalEval.grade.passed
                      ? "bg-[#1E4D3B] text-white shadow-sm"
                      : "bg-[#F2EFE9] text-[#1C1917]"
                  }`}
                >
                  {totalVersesCount}구절 목록
                </Link>
              )}
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
