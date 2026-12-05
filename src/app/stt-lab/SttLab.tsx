"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { verses, longestVerses } from "@/modules/bible";
import { useLongKoreanStt } from "@/modules/stt/useLongKoreanStt";
import { detectPlatform, detectSpeechSupport, recommendedMode } from "@/modules/stt/platform";
import type { PlatformInfo, SpeechSupport } from "@/modules/stt/platform";
import type { SttLogEntry } from "@/modules/stt/controller";
import type { SttMode, SttStatus } from "@/modules/stt/types";
import { gradeRecitation, PassStabilizer, PASS_THRESHOLD, type GradeResult, type WordStatus } from "@/modules/grader";

const STATUS_LABEL: Record<SttStatus, string> = {
  idle: "대기",
  starting: "마이크 준비 중",
  listening: "듣고 있어요",
  restarting: "끊김 없이 이어 듣는 중",
  stopped: "채점 완료",
  error: "오류",
};

const STATUS_COLOR: Record<SttStatus, string> = {
  idle: "bg-stone-200 text-stone-700",
  starting: "bg-amber-100 text-amber-800",
  listening: "bg-emerald-100 text-emerald-800",
  restarting: "bg-sky-100 text-sky-800",
  stopped: "bg-stone-800 text-white",
  error: "bg-red-100 text-red-800",
};

const WORD_COLOR: Record<WordStatus, string> = {
  correct: "text-emerald-700 font-medium",
  similar: "text-amber-600 underline decoration-dotted font-medium",
  wrong: "text-red-600 line-through",
  missing: "text-red-600 bg-red-50 rounded px-0.5",
};

const ERROR_HELP: Record<string, string> = {
  "not-allowed": "마이크 권한이 거부되었습니다. 주소창 왼쪽 자물쇠 → 권한 → 마이크 허용 후 다시 시도하세요.",
  "service-not-allowed": "브라우저가 음성인식 서비스를 허용하지 않습니다. Chrome 브라우저에서 열어주세요.",
  "audio-capture": "마이크를 사용할 수 없습니다. 다른 앱이 마이크를 사용 중인지 확인하세요.",
  "language-not-supported": "이 기기에서 한국어 음성인식을 지원하지 않습니다.",
  "restart-loop": "음성이 감지되지 않아 종료되었습니다. 마이크 가까이에서 다시 시작해 주세요.",
};

const LONGEST_IDS = new Set(longestVerses(5).map((v) => v.id));

interface LockedEvaluation {
  verseId: number;
  transcript: string;
  grade: GradeResult;
  elapsedSec: number;
  restarts: number;
}

export default function SttLab() {
  const [verseId, setVerseId] = useState(longestVerses(1)[0].id);
  const [mode, setMode] = useState<SttMode>("continuous");
  const [autoStop, setAutoStop] = useState(true);
  const [platform, setPlatform] = useState<PlatformInfo | null>(null);
  const [support, setSupport] = useState<SpeechSupport | null>(null);
  const [logs, setLogs] = useState<SttLogEntry[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [lockedResult, setLockedResult] = useState<LockedEvaluation | null>(null);
  const [copied, setCopied] = useState(false);

  const stabilizer = useRef(new PassStabilizer(600));
  const bestTranscriptRef = useRef("");

  useEffect(() => {
    const p = detectPlatform(navigator.userAgent);
    setPlatform(p);
    setSupport(detectSpeechSupport());
    setMode(recommendedMode(p));
  }, []);

  const onLog = useCallback((e: SttLogEntry) => setLogs((prev) => [...prev.slice(-299), e]), []);
  const { snapshot, supported, start, stop, reset } = useLongKoreanStt({ mode, onLog });

  const verse = verses.find((v) => v.id === verseId)!;
  const active = snapshot.status === "starting" || snapshot.status === "listening" || snapshot.status === "restarting";

  // 인식 도중 비어있지 않은 최신 텍스트를 항상 보존 (어떤 브라우저 이벤트로도 유실되지 않도록 이중 보호)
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

  // 채점 결과를 고정(박제)하는 함수: 한 번 고정되면 초기화/재시작 전까지 절대 지워지지 않음
  const lockCurrentEvaluation = useCallback(
    (reason: string) => {
      const text = snapshot.transcript.trim() ? snapshot.transcript : bestTranscriptRef.current;
      const g = gradeRecitation(verse.text, text);
      const elapsedSec = snapshot.startedAt ? Math.max(0, (Date.now() - snapshot.startedAt) / 1000) : 0;
      setLockedResult((prev) => {
        // stop() 직후 늦게 도착한 flush 결과가 더 길거나 점수가 높으면 반영하되, 더 짧은 값으로는 덮어쓰지 않음
        if (prev && prev.verseId === verse.id && prev.transcript.length > text.length && prev.grade.score >= g.score) {
          return prev;
        }
        return {
          verseId: verse.id,
          transcript: text,
          grade: g,
          elapsedSec: prev ? Math.max(prev.elapsedSec, elapsedSec) : elapsedSec,
          restarts: Math.max(prev?.restarts ?? 0, snapshot.restarts),
        };
      });
      setLogs((prev) => [
        ...prev,
        {
          t: snapshot.startedAt ? Date.now() - snapshot.startedAt : 0,
          type: reason,
          detail: `${Math.round(g.score * 1000) / 10}%`,
        },
      ]);
    },
    [snapshot.restarts, snapshot.startedAt, snapshot.transcript, verse.id, verse.text],
  );

  // 경과 시간 타이머
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [active]);

  // 1) 88% 이상 통과 조건 도달 시 0.6초 안정화 후 자동 종료 및 점수 고정
  useEffect(() => {
    if (!active || !autoStop) return;
    const isFinal = snapshot.interimText === "";
    const finishPass = () => {
      stop();
      lockCurrentEvaluation("auto-pass");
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
  }, [active, autoStop, liveGrade.passed, lockCurrentEvaluation, snapshot.interimText, stop]);

  // 2) 88% 미만이더라도 구절 끝부분(reachedEnd)까지 다 말하고 2초간 추가 발화가 없으면 자동 채점 완료 및 점수 고정
  useEffect(() => {
    if (!active || !autoStop || !liveGrade.reachedEnd || liveGrade.passed) return;
    const t = setTimeout(() => {
      stop();
      lockCurrentEvaluation("auto-finish-end");
    }, 2000);
    return () => clearTimeout(t);
  }, [active, autoStop, effectiveTranscript, liveGrade.passed, liveGrade.reachedEnd, lockCurrentEvaluation, stop]);

  // 3) 수동 중지, 침묵 자동 종료, 또는 stop() 직후 늦은 flush 도착 시 결과 고정/갱신
  useEffect(() => {
    if (snapshot.status === "stopped" || (snapshot.status === "error" && effectiveTranscript.trim().length > 0)) {
      lockCurrentEvaluation("locked");
    }
  }, [effectiveTranscript, lockCurrentEvaluation, snapshot.status]);

  const handleStart = () => {
    setLogs([]);
    setLockedResult(null);
    setCopied(false);
    bestTranscriptRef.current = "";
    stabilizer.current.reset();
    setNow(Date.now());
    start();
  };

  const handleStop = () => {
    stop();
    lockCurrentEvaluation("manual-stop");
  };

  const handleReset = () => {
    reset();
    setLogs([]);
    setLockedResult(null);
    setCopied(false);
    bestTranscriptRef.current = "";
    stabilizer.current.reset();
  };

  // 화면 단계: ready(본문 표시) → recording(본문 숨김 + 실시간 음성 텍스트) → result(점수 + 결과 영구 고정)
  const stage: "ready" | "recording" | "result" = active
    ? "recording"
    : lockedResult !== null || snapshot.status === "stopped" || snapshot.status === "error"
      ? "result"
      : "ready";

  const finalEval: LockedEvaluation = lockedResult ?? {
    verseId: verse.id,
    transcript: effectiveTranscript,
    grade: liveGrade,
    elapsedSec: elapsedLive,
    restarts: snapshot.restarts,
  };

  const scorePct = Math.round(finalEval.grade.score * 1000) / 10;

  const copyReport = async () => {
    const report = {
      app: "biblememory stt-lab",
      at: new Date().toISOString(),
      userAgent: navigator.userAgent,
      platform,
      support,
      mode,
      verse: { id: verse.id, reference: verse.reference, text: verse.text },
      transcript: finalEval.transcript,
      score: finalEval.grade.score,
      passed: finalEval.grade.passed,
      restarts: finalEval.restarts,
      error: snapshot.error,
      words: finalEval.grade.words,
      logs,
    };
    const text = JSON.stringify(report, null, 2);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
  };

  const finalPart = snapshot.finalText || (!snapshot.interimText ? effectiveTranscript : "");
  const interimPart = snapshot.interimText;

  return (
    <main className="mx-auto max-w-xl px-4 pb-40 pt-5">
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="text-xl font-bold">음성인식 실험실</h1>
        <Link href="/" className="text-sm text-stone-500 underline">
          처음으로
        </Link>
      </header>

      {/* 환경 경고 */}
      {platform?.isInApp && (
        <div className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {platform.inAppName} 앱 안에서는 음성인식이 동작하지 않을 수 있습니다. 오른쪽 위 메뉴에서{" "}
          <b>다른 브라우저로 열기 → Chrome</b>을 선택하세요.
        </div>
      )}
      {support && !support.secureContext && (
        <div className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          HTTPS 주소가 아니라서 마이크를 쓸 수 없습니다. Vercel 배포 주소(https://)로 접속하세요.
        </div>
      )}
      {!supported && (
        <div className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          이 브라우저는 음성인식(Web Speech API)을 지원하지 않습니다. Android Chrome에서 열어주세요.
        </div>
      )}

      {/* 설정 (암송 중에는 변경 잠금) */}
      <section className="mb-4 space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <label className="block text-sm font-medium text-stone-600">
          구절 선택
          <select
            className="mt-1 w-full rounded-lg border border-stone-300 bg-white p-2 text-base"
            value={verseId}
            disabled={active}
            onChange={(e) => {
              setVerseId(Number(e.target.value));
              handleReset();
            }}
          >
            {verses.map((v) => (
              <option key={v.id} value={v.id}>
                {LONGEST_IDS.has(v.id) ? "★ " : ""}
                {v.id}. {v.reference} ({v.text.replace(/\s/g, "").length}자)
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex flex-wrap gap-2">
            {(["continuous", "restart"] as const).map((m) => (
              <button
                key={m}
                disabled={active}
                onClick={() => setMode(m)}
                className={`rounded-full px-3 py-1.5 ${mode === m ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700"} disabled:opacity-50`}
              >
                {m === "continuous" ? "연속 모드 (continuous)" : "재시작 모드 (single-shot)"}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-stone-700">
            <input
              type="checkbox"
              disabled={active}
              checked={autoStop}
              onChange={(e) => setAutoStop(e.target.checked)}
            />
            완료 시 자동 채점
          </label>
        </div>
      </section>

      {/* ★ 핵심 메인 영역: 1) 대기=성경 본문 → 2) 암송중=본문 사라지고 실시간 음성 텍스트 → 3) 완료=점수 및 채점 결과 고정 */}
      {stage === "ready" && (
        <section className="mb-4 rounded-2xl bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold text-stone-500">{verse.reference}</p>
            <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600">
              준비 상태 · 본문 표시
            </span>
          </div>
          <p className="text-xl leading-relaxed text-stone-900">{verse.text}</p>
          <p className="mt-4 text-xs text-stone-400">
            아래 [암송 시작]을 누르면 이 본문이 사라지고 실시간 음성인식 텍스트가 이 자리에 표시됩니다.
          </p>
        </section>
      )}

      {stage === "recording" && (
        <section className="mb-4 rounded-2xl border-2 border-emerald-500/40 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-stone-500">{verse.reference}</p>
            <div className="flex items-center gap-2 text-xs">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${STATUS_COLOR[snapshot.status]}`}>
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />
                {STATUS_LABEL[snapshot.status]}
              </span>
              <span className="text-stone-500">{elapsedLive.toFixed(1)}초</span>
              {snapshot.restarts > 0 && <span className="text-stone-400">이어듣기 {snapshot.restarts}회</span>}
            </div>
          </div>

          {/* 본문이 사라진 바로 그 자리에 실시간 음성 → 텍스트 인식 과정 표시 */}
          <div className="min-h-36 rounded-xl bg-stone-50 p-4">
            {finalPart || interimPart ? (
              <p className="text-xl leading-relaxed text-stone-900">
                <span>{finalPart}</span>
                {interimPart && <span className="text-sky-700"> {interimPart}</span>}
                <span className="ml-1 inline-block h-5 w-0.5 animate-pulse bg-emerald-600 align-middle" />
              </p>
            ) : (
              <p className="text-lg text-stone-400">
                본문이 숨겨졌습니다. 지금 말씀을 암송하시면 인식되는 글자가 여기에 실시간으로 나타납니다...
              </p>
            )}
          </div>

          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full bg-stone-100">
              <div
                className="h-full bg-emerald-500 transition-all duration-200"
                style={{ width: `${Math.round(liveGrade.progress * 100)}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-stone-500">
              암송 진행률 {Math.round(liveGrade.progress * 100)}% · 다 암송하셨거나 멈추려면 아래 [중지 및 채점]을 누르세요
            </p>
          </div>
        </section>
      )}

      {stage === "result" && (
        <>
          {/* 최종 점수 고정 카드 (다시 시작 / 초기화 전까지 절대 사라지지 않음) */}
          <section
            className={`mb-4 rounded-2xl border-2 p-5 shadow-sm ${
              finalEval.grade.passed ? "border-emerald-500 bg-emerald-50/50" : "border-amber-400 bg-white"
            }`}
          >
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-semibold text-stone-600">{verse.reference} 채점 결과</span>
              <span className="text-xs text-stone-500">
                {finalEval.elapsedSec.toFixed(1)}초 · 재연결 {finalEval.restarts}회
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <div>
                <span
                  className={`text-5xl font-extrabold tracking-tight ${
                    finalEval.grade.passed ? "text-emerald-700" : "text-stone-900"
                  }`}
                >
                  {scorePct}%
                </span>
                <span className="ml-2 text-sm text-stone-500">/ 통과 기준 {PASS_THRESHOLD * 100}%</span>
              </div>
              <span
                className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${
                  finalEval.grade.passed ? "bg-emerald-600 text-white" : "bg-amber-100 text-amber-900"
                }`}
              >
                {finalEval.grade.passed ? "암송 통과!" : "재도전 필요"}
              </span>
            </div>
            {finalEval.grade.passed && (
              <p className="mt-3 text-sm font-medium text-emerald-800">
                기준(88%)을 통과했습니다! (본편 UI에서는 1.5초 후 다음 구절로 자동 이동합니다)
              </p>
            )}
            {snapshot.error && !finalEval.transcript && (
              <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
                {ERROR_HELP[snapshot.error] ?? `오류: ${snapshot.error}`}
              </p>
            )}
          </section>

          {/* 내가 말한 음성인식 텍스트 고정 표시 */}
          <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
            <p className="mb-2 text-sm font-semibold text-stone-500">내가 말한 음성인식 결과</p>
            <p className="text-lg leading-relaxed text-stone-900">
              {finalEval.transcript || <span className="text-stone-400">인식된 음성이 없습니다.</span>}
            </p>
          </section>

          {/* 원문 정오 비교 고정 표시 */}
          <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-stone-500">원문 비교</p>
              <div className="flex gap-2 text-xs">
                <span className="text-emerald-700">● 일치</span>
                <span className="text-amber-600">● 발음유사</span>
                <span className="text-red-600">● 누락/오답</span>
              </div>
            </div>
            <p className="text-lg leading-relaxed">
              {finalEval.grade.words.map((w, i) => (
                <span key={i} className={WORD_COLOR[w.status]}>
                  {w.text}{" "}
                </span>
              ))}
            </p>
          </section>
        </>
      )}

      {/* 진단 이벤트 로그 */}
      <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold text-stone-500">이벤트 로그 ({logs.length})</p>
          <button onClick={copyReport} className="rounded-full bg-stone-100 px-3 py-1 text-sm font-medium text-stone-700">
            {copied ? "복사됨 ✓" : "결과 복사"}
          </button>
        </div>
        <ol className="max-h-48 overflow-y-auto font-mono text-xs leading-5 text-stone-600">
          {logs.length === 0 ? (
            <li className="text-stone-300">아직 기록된 이벤트가 없습니다.</li>
          ) : (
            logs.map((l, i) => (
              <li key={i}>
                <span className="text-stone-400">{(l.t / 1000).toFixed(2)}s</span> {l.type}
                {l.detail ? <span className="text-stone-500"> · {l.detail}</span> : null}
              </li>
            ))
          )}
        </ol>
      </section>

      {/* 하단 고정 버튼 (한 손 조작) */}
      <div className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white/95 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-xl gap-3">
          {active ? (
            <button
              onClick={handleStop}
              className="flex-1 rounded-2xl bg-red-600 py-4 text-lg font-bold text-white active:scale-[0.98]"
            >
              중지 및 채점
            </button>
          ) : (
            <button
              onClick={handleStart}
              disabled={!supported}
              className="flex-1 rounded-2xl bg-stone-900 py-4 text-lg font-bold text-white active:scale-[0.98] disabled:opacity-40"
            >
              {stage === "ready" ? "암송 시작" : "다시 암송 시작"}
            </button>
          )}
          {stage !== "ready" && (
            <button
              onClick={handleReset}
              className="rounded-2xl bg-stone-100 px-5 py-4 font-semibold text-stone-700 active:scale-[0.98]"
            >
              본문 보기
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
