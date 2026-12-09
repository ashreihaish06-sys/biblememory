import { selectBestAlternative } from "./alternativeSelector";
import { foldSessionResults, mergeTranscripts } from "./transcriptMerger";
import type {
  RecognitionErrorEventLike,
  RecognitionEventLike,
  RecognitionFactory,
  RecognitionLike,
  SttMode,
  SttStatus,
} from "./types";

export interface SttSnapshot {
  status: SttStatus;
  /** 화면 표시용 전체 텍스트 (확정 + 임시) */
  transcript: string;
  /** 확정된 텍스트 (이전 세션 누적 + 현재 세션 final) */
  finalText: string;
  /** 현재 말하는 중인 임시 텍스트 */
  interimText: string;
  restarts: number;
  error: string | null;
  startedAt: number | null;
}

export interface SttLogEntry {
  /** start() 이후 경과 ms */
  t: number;
  type: string;
  detail?: string;
}

export interface LongSttOptions {
  factory: RecognitionFactory;
  mode?: SttMode;
  lang?: string;
  /** 현재 암송 중인 구절 본문 힌트 (다중 인식 후보 중 최적 발음 후보 선택에 사용) */
  referenceText?: string;
  /** onend 후 재시작까지 대기 (InvalidStateError 방지) */
  restartDelayMs?: number;
  /** 이 시간 동안 아무 이벤트가 없으면 엔진이 멈춘 것으로 보고 강제 재시작 */
  watchdogMs?: number;
  /** 결과 없이 끝난 세션이 연속 이 횟수를 넘으면 중단 (무한 재시작 방지) */
  maxEmptyRestarts?: number;
  /** 수동 stop() 후 브라우저 마지막 결과 flush 대기 시간 */
  stopFlushMs?: number;
  onUpdate?: (snapshot: SttSnapshot) => void;
  onLog?: (entry: SttLogEntry) => void;
  now?: () => number;
}

const FATAL_ERRORS = new Set(["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"]);

interface Session {
  rec: RecognitionLike;
  /** 슬롯별 마지막 비어있지 않은 텍스트 (Android가 빈 final을 보내도 기존 발화를 보존) */
  slotText: string[];
  slotFinal: boolean[];
  hadResult: boolean;
  /** 사용자 stop() 후 마지막 flush 이벤트를 기다리는 중인지 */
  closing: boolean;
}

function summarizeSession(s: Session): { sessionFinal: string; sessionInterim: string; sessionAll: string } {
  const finals: string[] = [];
  const interims: string[] = [];
  for (let i = 0; i < s.slotText.length; i++) {
    const t = s.slotText[i];
    if (!t) continue;
    if (s.slotFinal[i] || s.closing) finals.push(t);
    else interims.push(t);
  }
  const sessionFinal = foldSessionResults(finals);
  const sessionInterim = interims.join(" ").replace(/\s+/g, " ").trim();
  const sessionAll = mergeTranscripts(sessionFinal, sessionInterim, { allowRewrite: true });
  return { sessionFinal, sessionInterim, sessionAll };
}

/**
 * 긴 문장 한국어 연속 인식 컨트롤러.
 * 상태: idle → starting → listening ⇄ restarting → stopped | error
 *
 * 모바일 Chrome은 continuous 모드여도 침묵/시간 제한으로 세션을 끊는다(onend).
 * 사용자가 멈추기 전까지 세션을 투명하게 재시작하고, 세션별 텍스트를
 * 겹침 제거 병합해 하나의 긴 문장으로 유지한다.
 */
export class LongSttController {
  mode: SttMode;
  private readonly factory: RecognitionFactory;
  private readonly lang: string;
  private readonly restartDelayMs: number;
  private readonly watchdogMs: number;
  private readonly maxEmptyRestarts: number;
  private readonly stopFlushMs: number;
  private readonly onUpdate?: (s: SttSnapshot) => void;
  private readonly onLog?: (e: SttLogEntry) => void;
  private readonly now: () => number;
  private referenceText?: string;

  private status: SttStatus = "idle";
  private committed = "";
  private session: Session | null = null;
  private restarts = 0;
  private emptyStreak = 0;
  private error: string | null = null;
  private startedAt: number | null = null;
  private manualStop = false;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private stopFlushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(opts: LongSttOptions) {
    this.factory = opts.factory;
    this.mode = opts.mode ?? "continuous";
    this.lang = opts.lang ?? "ko-KR";
    this.restartDelayMs = opts.restartDelayMs ?? 120;
    this.watchdogMs = opts.watchdogMs ?? 12_000;
    this.maxEmptyRestarts = opts.maxEmptyRestarts ?? 10;
    this.stopFlushMs = opts.stopFlushMs ?? 600;
    this.onUpdate = opts.onUpdate;
    this.onLog = opts.onLog;
    this.now = opts.now ?? (() => Date.now());
    this.referenceText = opts.referenceText;
  }

  setReferenceText(referenceText?: string): void {
    this.referenceText = referenceText;
  }

  getSnapshot(): SttSnapshot {
    const s = this.session;
    const { sessionFinal, sessionInterim, sessionAll } = s
      ? summarizeSession(s)
      : { sessionFinal: "", sessionInterim: "", sessionAll: "" };
    return {
      status: this.status,
      transcript: mergeTranscripts(this.committed, sessionAll),
      finalText: mergeTranscripts(this.committed, sessionFinal),
      interimText: sessionInterim,
      restarts: this.restarts,
      error: this.error,
      startedAt: this.startedAt,
    };
  }

  get isActive(): boolean {
    return this.status === "starting" || this.status === "listening" || this.status === "restarting";
  }

  start(): void {
    if (this.isActive) return;
    this.clearTimers();
    this.closeSession("abort");
    this.committed = "";
    this.restarts = 0;
    this.emptyStreak = 0;
    this.error = null;
    this.manualStop = false;
    this.startedAt = this.now();
    this.status = "starting";
    this.log("start", `mode=${this.mode}`);
    this.emit();
    this.openSession();
  }

  /**
   * 사용자 중지: 재시작 루프를 끝내고 지금까지의 텍스트(임시 포함)를 즉시 확정한다.
   * 동시에 rec.stop()으로 브라우저 버퍼에 남은 마지막 발화까지 안전하게 회수한다.
   */
  stop(): void {
    if (!this.isActive) return;
    this.manualStop = true;
    this.clearTimers();
    this.status = "stopped";
    const s = this.session;
    if (s) {
      s.closing = true;
      for (let i = 0; i < s.slotText.length; i++) {
        if (s.slotText[i]) s.slotFinal[i] = true;
      }
      try {
        s.rec.stop();
      } catch {
        this.closeSession("abort");
      }
      if (this.session === s) {
        this.stopFlushTimer = setTimeout(() => {
          this.stopFlushTimer = null;
          if (this.session === s) {
            this.closeSession("abort");
            this.emit();
          }
        }, this.stopFlushMs);
      }
    }
    this.log("stop");
    this.emit();
  }

  reset(): void {
    this.manualStop = true;
    this.clearTimers();
    this.closeSession("abort");
    this.committed = "";
    this.restarts = 0;
    this.emptyStreak = 0;
    this.error = null;
    this.startedAt = null;
    this.status = "idle";
    this.emit();
  }

  dispose(): void {
    this.manualStop = true;
    this.clearTimers();
    this.closeSession("abort");
  }

  // ---- 내부 ----

  private openSession(): void {
    const rec = this.factory();
    rec.lang = this.lang;
    rec.continuous = this.mode === "continuous";
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    const s: Session = { rec, slotText: [], slotFinal: [], hadResult: false, closing: false };
    this.session = s;

    rec.onstart = () => this.handleStart(s);
    rec.onresult = (ev) => this.handleResult(s, ev);
    rec.onerror = (ev) => this.handleError(s, ev);
    rec.onend = () => this.handleEnd(s);

    try {
      rec.start();
      this.armWatchdog(s);
    } catch (e) {
      const name = e instanceof Error ? e.name : String(e);
      this.log("start-failed", name);
      this.detach(s);
      this.session = null;
      if (this.manualStop) return;
      this.emptyStreak++;
      if (this.emptyStreak > this.maxEmptyRestarts) {
        this.finishOnSilenceOrFail();
        return;
      }
      this.scheduleRestart();
    }
  }

  private handleStart(s: Session): void {
    if (this.session !== s || s.closing) return;
    this.status = "listening";
    this.log("onstart");
    this.armWatchdog(s);
    this.emit();
  }

  private handleResult(s: Session, ev: RecognitionEventLike): void {
    if (this.session !== s) return;
    // Android Chrome은 앞선 슬롯을 조용히 isFinal=true로 바꾸거나 침묵 시 빈 final("")을 보낸다.
    // 항상 0번부터 전체 슬롯을 스캔하고, 비어있지 않은 텍스트만 덮어써서 발화 손실을 원천 차단한다.
    for (let i = 0; i < ev.results.length; i++) {
      const r = ev.results[i];
      const t = selectBestAlternative(r, this.referenceText);
      if (t) s.slotText[i] = t;
      if (r.isFinal || s.closing) s.slotFinal[i] = true;
    }
    if (s.slotText.some(Boolean)) {
      s.hadResult = true;
      this.emptyStreak = 0;
    }
    if (s.closing) {
      this.log("onresult-flush", this.getSnapshot().transcript.slice(-40));
      this.emit();
      return;
    }
    if (this.status !== "listening") this.status = "listening";
    this.armWatchdog(s);
    this.log("onresult", this.getSnapshot().transcript.slice(-40));
    this.emit();
  }

  private handleError(s: Session, ev: RecognitionErrorEventLike): void {
    if (this.session !== s) return;
    this.log("onerror", ev.error);
    if (s.closing) return;
    if (FATAL_ERRORS.has(ev.error)) {
      this.closeSession("abort");
      this.fail(ev.error);
    }
    // no-speech / network / aborted 등은 onend에서 재시작으로 복구
  }

  private handleEnd(s: Session): void {
    if (this.session !== s) return;
    this.log("onend");
    const wasClosing = s.closing;
    this.closeSession("none");
    if (wasClosing || this.manualStop) {
      this.emit();
      return;
    }
    if (!s.hadResult) {
      this.emptyStreak++;
      if (this.emptyStreak > this.maxEmptyRestarts) {
        this.finishOnSilenceOrFail();
        return;
      }
    }
    this.scheduleRestart();
  }

  private scheduleRestart(): void {
    this.status = "restarting";
    this.restarts++;
    this.emit();
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.manualStop) return;
      this.openSession();
    }, this.restartDelayMs);
  }

  private armWatchdog(s: Session): void {
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = setTimeout(() => {
      this.watchdogTimer = null;
      if (this.session !== s || this.manualStop || s.closing) return;
      this.log("watchdog", "no events, forcing restart");
      this.closeSession("abort");
      this.scheduleRestart();
    }, this.watchdogMs);
  }

  /** 현재 세션 텍스트를 확정 버퍼로 옮기고 세션을 분리한다. */
  private closeSession(action: "abort" | "none"): void {
    const s = this.session;
    if (!s) return;
    const { sessionAll } = summarizeSession(s);
    this.committed = mergeTranscripts(this.committed, sessionAll);
    this.detach(s);
    this.session = null;
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.stopFlushTimer) {
      clearTimeout(this.stopFlushTimer);
      this.stopFlushTimer = null;
    }
    if (action === "abort") {
      try {
        s.rec.abort();
      } catch {
        /* 이미 종료된 엔진 */
      }
    }
  }

  private detach(s: Session): void {
    s.rec.onstart = null;
    s.rec.onresult = null;
    s.rec.onerror = null;
    s.rec.onend = null;
  }

  /** 이미 인식된 발화가 있으면 오류가 아니라 정상 종료(채점 완료)로 처리한다. */
  private finishOnSilenceOrFail(): void {
    if (this.committed.trim().length > 0) {
      this.manualStop = true;
      this.clearTimers();
      this.error = null;
      this.status = "stopped";
      this.log("auto-stop", "silence-after-speech");
      this.emit();
      return;
    }
    this.fail("restart-loop");
  }

  private fail(code: string): void {
    this.manualStop = true;
    this.clearTimers();
    this.error = code;
    this.status = "error";
    this.log("error", code);
    this.emit();
  }

  private clearTimers(): void {
    if (this.restartTimer) clearTimeout(this.restartTimer);
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    if (this.stopFlushTimer) clearTimeout(this.stopFlushTimer);
    this.restartTimer = null;
    this.watchdogTimer = null;
    this.stopFlushTimer = null;
  }

  private log(type: string, detail?: string): void {
    if (!this.onLog) return;
    this.onLog({ t: this.startedAt === null ? 0 : this.now() - this.startedAt, type, detail });
  }

  private emit(): void {
    this.onUpdate?.(this.getSnapshot());
  }
}
