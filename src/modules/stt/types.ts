/**
 * Web Speech API의 최소 부분집합. 컨트롤러는 이 인터페이스에만 의존하므로
 * 실제 브라우저 엔진(webSpeechAdapter)과 테스트용 Mock을 자유롭게 교체할 수 있다.
 */
export interface RecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

export interface RecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternativeLike;
}

export interface RecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResultLike>;
}

export interface RecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((ev: unknown) => void) | null;
  onresult: ((ev: RecognitionEventLike) => void) | null;
  onerror: ((ev: RecognitionErrorEventLike) => void) | null;
  onend: ((ev: unknown) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type RecognitionFactory = () => RecognitionLike;

/** continuous: continuous=true + 중복 제거 / restart: continuous=false + 발화마다 고속 재시작 */
export type SttMode = "continuous" | "restart";

export type SttStatus = "idle" | "starting" | "listening" | "restarting" | "stopped" | "error";
