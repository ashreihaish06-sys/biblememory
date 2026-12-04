import type { SttMode } from "./types";

export interface PlatformInfo {
  isAndroid: boolean;
  isIOS: boolean;
  isChrome: boolean;
  isSamsung: boolean;
  isInApp: boolean;
  inAppName: string | null;
}

const IN_APP: Array<[RegExp, string]> = [
  [/KAKAOTALK/i, "카카오톡"],
  [/NAVER\(inapp/i, "네이버"],
  [/Instagram/i, "인스타그램"],
  [/FBAN|FBAV/i, "페이스북"],
  [/\bLine\//i, "라인"],
  [/DaumApps/i, "다음"],
  [/BAND\//i, "밴드"],
];

export function detectPlatform(ua: string): PlatformInfo {
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isSamsung = /SamsungBrowser/i.test(ua);
  let inAppName: string | null = null;
  for (const [re, name] of IN_APP) {
    if (re.test(ua)) {
      inAppName = name;
      break;
    }
  }
  // Android WebView(; wv)) 도 인앱으로 취급
  if (!inAppName && isAndroid && /;\s*wv\)/.test(ua)) inAppName = "앱 내장 브라우저";
  const isInApp = inAppName !== null;
  const isChrome = /Chrome\/\d+/i.test(ua) && !isSamsung && !/Edg\//i.test(ua) && !/OPR\//i.test(ua) && !isInApp;
  return { isAndroid, isIOS, isChrome, isSamsung, isInApp, inAppName };
}

/**
 * 기본 인식 모드. Android Chrome 최적값은 /stt-lab 실기기 비교로 확정한다.
 * iOS Safari는 continuous 모드가 불안정하므로 발화 단위 재시작 모드를 쓴다.
 */
export function recommendedMode(p: PlatformInfo): SttMode {
  return p.isIOS ? "restart" : "continuous";
}

export interface SpeechSupport {
  speechSupported: boolean;
  secureContext: boolean;
  wakeLockSupported: boolean;
}

export function detectSpeechSupport(): SpeechSupport {
  if (typeof window === "undefined") {
    return { speechSupported: false, secureContext: false, wakeLockSupported: false };
  }
  const w = window as unknown as Record<string, unknown>;
  return {
    speechSupported: Boolean(w.SpeechRecognition || w.webkitSpeechRecognition),
    secureContext: window.isSecureContext,
    wakeLockSupported: typeof navigator !== "undefined" && "wakeLock" in navigator,
  };
}
