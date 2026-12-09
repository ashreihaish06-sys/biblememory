"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LongSttController, type SttLogEntry, type SttSnapshot } from "./controller";
import { createWebSpeechFactory } from "./adapters/webSpeechAdapter";
import { WakeLockManager } from "./wakeLock";
import type { RecognitionFactory, SttMode } from "./types";

const INITIAL: SttSnapshot = {
  status: "idle",
  transcript: "",
  finalText: "",
  interimText: "",
  restarts: 0,
  error: null,
  startedAt: null,
};

export interface UseLongKoreanSttOptions {
  mode: SttMode;
  /** 현재 암송 중인 성경 구절 본문 힌트 (선택값, 다중 후보 중 최적 발음 후보 선택에 활용) */
  referenceText?: string;
  /** 테스트/E2E에서 Mock 엔진 주입용. 생략 시 브라우저 Web Speech API 사용 */
  factory?: RecognitionFactory;
  onLog?: (entry: SttLogEntry) => void;
}

export interface UseLongKoreanStt {
  snapshot: SttSnapshot;
  supported: boolean;
  start: () => void;
  stop: () => void;
  reset: () => void;
}

/**
 * 긴 문장 한국어 STT React 훅. 시작은 반드시 사용자 터치 핸들러 안에서 호출할 것.
 * 인식 중에는 화면 꺼짐을 막고(Wake Lock), 멈추거나 언마운트되면 해제한다.
 */
export function useLongKoreanStt(opts: UseLongKoreanSttOptions): UseLongKoreanStt {
  const [snapshot, setSnapshot] = useState<SttSnapshot>(INITIAL);
  const [supported, setSupported] = useState(true);
  const controllerRef = useRef<LongSttController | null>(null);
  const wakeLockRef = useRef<WakeLockManager | null>(null);
  const onLogRef = useRef(opts.onLog);
  onLogRef.current = opts.onLog;
  const referenceTextRef = useRef(opts.referenceText);
  referenceTextRef.current = opts.referenceText;

  useEffect(() => {
    const factory = opts.factory ?? createWebSpeechFactory();
    if (!factory) {
      setSupported(false);
      return;
    }
    setSupported(true);
    const wakeLock = new WakeLockManager();
    wakeLockRef.current = wakeLock;
    const controller = new LongSttController({
      factory,
      mode: opts.mode,
      referenceText: referenceTextRef.current,
      onUpdate: (s) => {
        setSnapshot(s);
        if (s.status === "stopped" || s.status === "error" || s.status === "idle") void wakeLock.release();
      },
      onLog: (e) => onLogRef.current?.(e),
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      void wakeLock.release();
      controllerRef.current = null;
    };
  }, [opts.factory, opts.mode]);

  useEffect(() => {
    controllerRef.current?.setReferenceText(opts.referenceText);
  }, [opts.referenceText]);

  const start = useCallback(() => {
    const c = controllerRef.current;
    if (!c) return;
    c.start();
    void wakeLockRef.current?.acquire();
  }, []);
  const stop = useCallback(() => controllerRef.current?.stop(), []);
  const reset = useCallback(() => controllerRef.current?.reset(), []);

  return { snapshot, supported, start, stop, reset };
}
