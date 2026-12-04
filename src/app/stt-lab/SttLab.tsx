"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { verses, longestVerses } from "@/modules/bible";
import { useLongKoreanStt } from "@/modules/stt/useLongKoreanStt";
import { detectPlatform, detectSpeechSupport, recommendedMode } from "@/modules/stt/platform";
import type { PlatformInfo, SpeechSupport } from "@/modules/stt/platform";
import type { SttLogEntry } from "@/modules/stt/controller";
import type { SttMode, SttStatus } from "@/modules/stt/types";
import { gradeRecitation, PassStabilizer, PASS_THRESHOLD, type WordStatus } from "@/modules/grader";

const STATUS_LABEL: Record<SttStatus, string> = {
  idle: "대기",
  starting: "시작 중",
  listening: "듣고 있어요",
  restarting: "끊김 없이 재연결 중",
  stopped: "중지됨",
  error: "오류",
};

const STATUS_COLOR: Record<SttStatus, string> = {
  idle: "bg-stone-200 text-stone-700",
  starting: "bg-amber-100 text-amber-800",
  listening: "bg-emerald-100 text-emerald-800",
  restarting: "bg-sky-100 text-sky-800",
  stopped: "bg-stone-200 text-stone-700",
  error: "bg-red-100 text-red-800",
};

const WORD_COLOR: Record<WordStatus, string> = {
  correct: "text-emerald-700",
  similar: "text-amber-600 underline decoration-dotted",
  wrong: "text-red-600 line-through",
  missing: "text-red-500/70 bg-red-50",
};

const ERROR_HELP: Record<string, string> = {
  "not-allowed": "마이크 권한이 거부되었습니다. 주소창 자물쇠 → 권한 → 마이크 허용 후 다시 시도하세요.",
  "service-not-allowed": "브라우저가 음성인식 서비스를 허용하지 않습니다. Chrome에서 열어주세요.",
  "audio-capture": "마이크를 찾을 수 없습니다. 다른 앱이 마이크를 쓰고 있는지 확인하세요.",
  "language-not-supported": "이 기기에서 한국어 음성인식을 지원하지 않습니다.",
  "restart-loop": "음성이 계속 감지되지 않아 중지했습니다. 다시 시작해 주세요.",
};

const LONGEST_IDS = new Set(longestVerses(5).map((v) => v.id));

export default function SttLab() {
  const [verseId, setVerseId] = useState(longestVerses(1)[0].id);
  const [mode, setMode] = useState<SttMode>("continuous");
  const [showText, setShowText] = useState(true);
  const [autoStop, setAutoStop] = useState(true);
  const [platform, setPlatform] = useState<PlatformInfo | null>(null);
  const [support, setSupport] = useState<SpeechSupport | null>(null);
  const [logs, setLogs] = useState<SttLogEntry[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [passedAt, setPassedAt] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const stabilizer = useRef(new PassStabilizer(600));

  useEffect(() => {
    const p = detectPlatform(navigator.userAgent);
    setPlatform(p);
    setSupport(detectSpeechSupport());
    setMode(recommendedMode(p));
  }, []);

  const onLog = useCallback((e: SttLogEntry) => setLogs((prev) => [...prev.slice(-299), e]), []);
  const { snapshot, supported, start, stop, reset } = useLongKoreanStt({ mode, onLog });

  const verse = verses.find((v) => v.id === verseId)!;
  const grade = useMemo(() => gradeRecitation(verse.text, snapshot.transcript), [verse.text, snapshot.transcript]);
  const active = snapshot.status === "starting" || snapshot.status === "listening" || snapshot.status === "restarting";

  // 경과 시간
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);

  // 통과 판정 (0.6초 안정화 또는 확정 텍스트 기준) → 자동 정지
  useEffect(() => {
    if (!active || !autoStop) return;
    const isFinal = snapshot.interimText === "";
    const confirm = () => {
      stop();
      setPassedAt(Date.now());
      setLogs((prev) => [...prev, { t: snapshot.startedAt ? Date.now() - snapshot.startedAt : 0, type: "pass", detail: `${Math.round(grade.score * 100)}%` }]);
    };
    if (stabilizer.current.update(grade.passed, Date.now(), { final: isFinal })) {
      confirm();
      return;
    }
    if (grade.passed) {
      const t = setTimeout(() => {
        if (stabilizer.current.update(true, Date.now())) confirm();
      }, 650);
      return () => clearTimeout(t);
    }
  }, [active, autoStop, grade.passed, grade.score, snapshot.interimText, snapshot.startedAt, stop]);

  const handleStart = () => {
    setLogs([]);
    setPassedAt(null);
    setCopied(false);
    stabilizer.current.reset();
    start();
  };

  const handleReset = () => {
    reset();
    setLogs([]);
    setPassedAt(null);
    stabilizer.current.reset();
  };

  const elapsed = snapshot.startedAt ? ((active ? now : (logs.at(-1)?.t ?? 0) + snapshot.startedAt) - snapshot.startedAt) / 1000 : 0;

  const copyReport = async () => {
    const report = {
      app: "biblememory stt-lab",
      at: new Date().toISOString(),
      userAgent: navigator.userAgent,
      platform,
      support,
      mode,
      verse: { id: verse.id, reference: verse.reference, text: verse.text },
      transcript: snapshot.transcript,
      score: grade.score,
      passed: grade.passed,
      restarts: snapshot.restarts,
      error: snapshot.error,
      words: grade.words,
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

  const scorePct = Math.round(grade.score * 1000) / 10;
  const finalPart = snapshot.finalText;
  const interimPart = snapshot.interimText;

  return (
    <main className="mx-auto max-w-xl px-4 pb-40 pt-5">
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="text-xl font-bold">음성인식 실험실</h1>
        <a href="/" className="text-sm text-stone-500 underline">
          처음으로
        </a>
      </header>

      {/* 환경 경고 */}
      {platform?.isInApp && (
        <div className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {platform.inAppName} 앱 안에서는 음성인식이 동작하지 않을 수 있습니다. 오른쪽 위 메뉴에서 <b>다른 브라우저로 열기 → Chrome</b>을
          선택하세요.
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

      {/* 설정 */}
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
        <div className="flex flex-wrap gap-2 text-sm">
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
        <div className="flex flex-wrap gap-4 text-sm text-stone-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showText} onChange={(e) => setShowText(e.target.checked)} /> 본문 보기
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={autoStop} onChange={(e) => setAutoStop(e.target.checked)} /> 통과 시 자동 정지
          </label>
        </div>
      </section>

      {/* 본문 */}
      <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
        <p className="mb-2 text-sm font-semibold text-stone-500">{verse.reference}</p>
        {showText || snapshot.status === "stopped" ? (
          <p className="text-lg leading-relaxed">
            {snapshot.transcript
              ? grade.words.map((w, i) => (
                  <span key={i} className={WORD_COLOR[w.status]}>
                    {w.text}{" "}
                  </span>
                ))
              : verse.text}
          </p>
        ) : (
          <p className="text-lg text-stone-300">본문 숨김</p>
        )}
      </section>

      {/* 상태 + 점수 */}
      <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className={`rounded-full px-3 py-1 font-semibold ${STATUS_COLOR[snapshot.status]}`}>{STATUS_LABEL[snapshot.status]}</span>
          <span className="text-stone-500">{elapsed.toFixed(1)}초</span>
          <span className="text-stone-500">재연결 {snapshot.restarts}회</span>
          <span className="text-stone-500">모드 {mode}</span>
        </div>
        <div className="mb-1 flex items-end justify-between">
          <span className={`text-4xl font-bold ${grade.passed ? "text-emerald-600" : "text-stone-800"}`}>{scorePct}%</span>
          <span className="text-sm text-stone-500">통과 기준 {PASS_THRESHOLD * 100}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-stone-100">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.round(grade.progress * 100)}%` }} />
        </div>
        <p className="mt-1 text-xs text-stone-500">진행 {Math.round(grade.progress * 100)}% · 끝까지 도달 {grade.reachedEnd ? "예" : "아니오"}</p>
        {passedAt && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-center font-semibold text-emerald-700">암송 통과! (실제 앱에서는 1.5초 후 다음 구절로 이동)</p>}
        {snapshot.error && (
          <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{ERROR_HELP[snapshot.error] ?? `오류: ${snapshot.error}`}</p>
        )}
      </section>

      {/* 인식 텍스트 */}
      <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
        <p className="mb-2 text-sm font-semibold text-stone-500">인식된 텍스트</p>
        <p className="min-h-16 text-lg leading-relaxed">
          {finalPart}
          {interimPart && <span className="text-stone-400"> {interimPart}</span>}
          {!finalPart && !interimPart && <span className="text-stone-300">아직 없음</span>}
        </p>
      </section>

      {/* 로그 */}
      <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold text-stone-500">이벤트 로그 ({logs.length})</p>
          <button onClick={copyReport} className="rounded-full bg-stone-100 px-3 py-1 text-sm">
            {copied ? "복사됨 ✓" : "결과 복사"}
          </button>
        </div>
        <ol className="max-h-56 overflow-y-auto font-mono text-xs leading-5 text-stone-600">
          {logs.map((l, i) => (
            <li key={i}>
              <span className="text-stone-400">{(l.t / 1000).toFixed(2)}s</span> {l.type}
              {l.detail ? <span className="text-stone-500"> · {l.detail}</span> : null}
            </li>
          ))}
        </ol>
      </section>

      {/* 하단 고정 버튼 (한 손 조작) */}
      <div className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white/95 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-xl gap-3">
          {active ? (
            <button onClick={stop} className="flex-1 rounded-2xl bg-red-600 py-4 text-lg font-bold text-white active:scale-[0.98]">
              중지 및 채점
            </button>
          ) : (
            <button
              onClick={handleStart}
              disabled={!supported}
              className="flex-1 rounded-2xl bg-stone-900 py-4 text-lg font-bold text-white active:scale-[0.98] disabled:opacity-40"
            >
              {snapshot.status === "idle" ? "암송 시작" : "다시 시작"}
            </button>
          )}
          <button onClick={handleReset} className="rounded-2xl bg-stone-100 px-5 py-4 font-semibold text-stone-700">
            초기화
          </button>
        </div>
      </div>
    </main>
  );
}
