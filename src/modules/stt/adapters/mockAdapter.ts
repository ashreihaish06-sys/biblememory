import type {
  RecognitionErrorEventLike,
  RecognitionEventLike,
  RecognitionLike,
  RecognitionResultLike,
} from "../types";

export interface MockResultInput {
  transcript: string;
  isFinal: boolean;
  /** 다중 후보 시뮬레이션용 (생략 시 [transcript] 단일 후보) */
  alternatives?: readonly string[];
}

/**
 * 테스트/시뮬레이션용 가짜 인식 엔진. 실제 Android Chrome에서 관찰되는
 * 강제 onend, 누적 중복 결과, 에러를 그대로 재현할 수 있다.
 */
export class MockRecognition implements RecognitionLike {
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: RecognitionLike["onstart"] = null;
  onresult: RecognitionLike["onresult"] = null;
  onerror: RecognitionLike["onerror"] = null;
  onend: RecognitionLike["onend"] = null;

  startCalls = 0;
  stopCalls = 0;
  abortCalls = 0;
  private results: MockResultInput[] = [];

  constructor(private readonly throwOnStart = false) {}

  start(): void {
    this.startCalls++;
    if (this.throwOnStart) {
      const err = new Error("recognition has already started");
      err.name = "InvalidStateError";
      throw err;
    }
  }
  stop(): void {
    this.stopCalls++;
  }
  abort(): void {
    this.abortCalls++;
  }

  emitStart(): void {
    this.onstart?.({});
  }

  /**
   * 세션의 결과 목록을 전달한다. results는 브라우저처럼 세션 누적 목록이며,
   * resultIndex는 이번 이벤트에서 변경된 첫 인덱스다.
   */
  emitResults(results: MockResultInput[], resultIndex = 0): void {
    this.results = results;
    const list: RecognitionResultLike[] = results.map((r) => {
      const alts = r.alternatives && r.alternatives.length > 0 ? r.alternatives : [r.transcript];
      const slot: Record<number, { transcript: string; confidence?: number }> & {
        isFinal: boolean;
        length: number;
      } = {
        isFinal: r.isFinal,
        length: alts.length,
      };
      alts.forEach((t, idx) => {
        slot[idx] = { transcript: t, confidence: Math.max(0.5, 0.9 - idx * 0.05) };
      });
      return slot;
    });
    const ev: RecognitionEventLike = { resultIndex, results: list };
    this.onresult?.(ev);
  }

  emitError(error: string): void {
    const ev: RecognitionErrorEventLike = { error };
    this.onerror?.(ev);
  }

  emitEnd(): void {
    this.onend?.({});
  }

  get lastResults(): readonly MockResultInput[] {
    return this.results;
  }
}

export interface MockRecognitionFactory {
  create: () => MockRecognition;
  instances: MockRecognition[];
  latest: () => MockRecognition;
}

export function createMockRecognitionFactory(opts: { throwOnStartTimes?: number } = {}): MockRecognitionFactory {
  const instances: MockRecognition[] = [];
  let throwsLeft = opts.throwOnStartTimes ?? 0;
  return {
    instances,
    create: () => {
      const rec = new MockRecognition(throwsLeft > 0);
      if (throwsLeft > 0) throwsLeft--;
      instances.push(rec);
      return rec;
    },
    latest: () => {
      const rec = instances[instances.length - 1];
      if (!rec) throw new Error("no recognition instance created yet");
      return rec;
    },
  };
}
