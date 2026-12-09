export { LongSttController } from "./controller";
export type { SttSnapshot, SttLogEntry, LongSttOptions } from "./controller";
export { selectBestAlternative } from "./alternativeSelector";
export { mergeTranscripts, foldSessionResults } from "./transcriptMerger";
export { detectPlatform, detectSpeechSupport, recommendedMode } from "./platform";
export type { PlatformInfo, SpeechSupport } from "./platform";
export { createWebSpeechFactory } from "./adapters/webSpeechAdapter";
export { WakeLockManager } from "./wakeLock";
export type * from "./types";
