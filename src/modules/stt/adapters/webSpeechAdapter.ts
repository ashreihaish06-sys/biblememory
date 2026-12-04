import type { RecognitionFactory, RecognitionLike } from "../types";

type RecognitionCtor = new () => RecognitionLike;

/** 브라우저 내장 음성인식(Web Speech API) 팩토리. 미지원 브라우저면 null. */
export function createWebSpeechFactory(): RecognitionFactory | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  return () => new Ctor();
}
