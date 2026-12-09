import { DEFAULT_VERSES_COUNT, loadCustomVerses, type StorageLike } from "./customVersesStore";

export type { StorageLike } from "./customVersesStore";

export const PROGRESS_STORAGE_KEY = "biblememory:progress:v1";
export const TOTAL_VERSES = DEFAULT_VERSES_COUNT;

export interface ProgressState {
  /** 현재 학습 중인 구절 ID (기본 1..50 및 사용자 추가 구절 ID) */
  currentVerseId: number;
  /** 88% 이상 통과한 구절 ID 목록 (중복 없음, 오름차순) */
  completedIds: number[];
  /** 구절별 최고 점수 (0~100, 소수 첫째 자리까지) */
  bestScores: Record<number, number>;
  /** 마지막 저장 시각 (ms) */
  updatedAt: number;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getValidCustomIds(storage: StorageLike | null): Set<number> {
  if (!storage) return new Set<number>();
  return new Set(loadCustomVerses(storage).map((v) => v.id));
}

function isValidVerseId(id: unknown, validCustomIds: ReadonlySet<number>): id is number {
  if (typeof id !== "number" || !Number.isInteger(id) || id < 1) return false;
  if (id <= TOTAL_VERSES) return true;
  return validCustomIds.has(id);
}

function clampVerseId(id: unknown, validCustomIds: ReadonlySet<number>): number {
  const n = typeof id === "number" ? Math.trunc(id) : Number.NaN;
  if (!isValidVerseId(n, validCustomIds)) return 1;
  return n;
}

function toScorePct(scoreRatio: number): number {
  if (!Number.isFinite(scoreRatio)) return 0;
  const clamped = Math.min(1, Math.max(0, scoreRatio));
  return Math.round(clamped * 1000) / 10;
}

export function createDefaultProgress(): ProgressState {
  return {
    currentVerseId: 1,
    completedIds: [],
    bestScores: {},
    updatedAt: 0,
  };
}

function sanitizeProgress(raw: unknown, validCustomIds: ReadonlySet<number>): ProgressState {
  if (!raw || typeof raw !== "object") return createDefaultProgress();
  const obj = raw as Record<string, unknown>;

  const currentVerseId = clampVerseId(obj.currentVerseId, validCustomIds);

  const completedSet = new Set<number>();
  if (Array.isArray(obj.completedIds)) {
    for (const item of obj.completedIds) {
      if (isValidVerseId(item, validCustomIds)) {
        completedSet.add(item);
      }
    }
  }
  const completedIds = [...completedSet].sort((a, b) => a - b);

  const bestScores: Record<number, number> = {};
  if (obj.bestScores && typeof obj.bestScores === "object") {
    for (const [k, v] of Object.entries(obj.bestScores as Record<string, unknown>)) {
      const id = Number(k);
      if (isValidVerseId(id, validCustomIds) && typeof v === "number" && Number.isFinite(v)) {
        bestScores[id] = Math.min(100, Math.max(0, Math.round(v * 10) / 10));
      }
    }
  }

  const updatedAt = typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0;

  return { currentVerseId, completedIds, bestScores, updatedAt };
}

export function loadProgress(storage: StorageLike | null = getDefaultStorage()): ProgressState {
  if (!storage) return createDefaultProgress();
  try {
    const raw = storage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const validCustomIds = getValidCustomIds(storage);
    return sanitizeProgress(JSON.parse(raw), validCustomIds);
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(state: ProgressState, storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 프라이빗 브라우징이나 용량 초과 시 앱 동작이 멈추지 않도록 무시
  }
}

export function setCurrentVerse(
  state: ProgressState,
  verseId: number,
  storage: StorageLike | null = getDefaultStorage(),
): ProgressState {
  const validCustomIds = getValidCustomIds(storage);
  const nextId = clampVerseId(verseId, validCustomIds);
  if (state.currentVerseId === nextId) return state;
  const next: ProgressState = {
    ...state,
    currentVerseId: nextId,
    updatedAt: Date.now(),
  };
  saveProgress(next, storage);
  return next;
}

export function recordAttempt(
  state: ProgressState,
  verseId: number,
  scoreRatio: number,
  passed: boolean,
  storage: StorageLike | null = getDefaultStorage(),
): ProgressState {
  const validCustomIds = getValidCustomIds(storage);
  const validId = clampVerseId(verseId, validCustomIds);
  const pct = toScorePct(scoreRatio);
  const prevBest = state.bestScores[validId] ?? 0;
  const nextBest = Math.max(prevBest, pct);

  const completedSet = new Set(state.completedIds);
  if (passed) completedSet.add(validId);

  const next: ProgressState = {
    currentVerseId: state.currentVerseId,
    completedIds: [...completedSet].sort((a, b) => a - b),
    bestScores: {
      ...state.bestScores,
      [validId]: nextBest,
    },
    updatedAt: Date.now(),
  };
  saveProgress(next, storage);
  return next;
}

export function removeVerseProgress(
  state: ProgressState,
  verseId: number,
  storage: StorageLike | null = getDefaultStorage(),
): ProgressState {
  const nextCompleted = state.completedIds.filter((id) => id !== verseId);
  const nextBestScores: Record<number, number> = {};
  for (const [key, score] of Object.entries(state.bestScores)) {
    const id = Number(key);
    if (id !== verseId) {
      nextBestScores[id] = score;
    }
  }

  const next: ProgressState = {
    currentVerseId: state.currentVerseId === verseId ? 1 : state.currentVerseId,
    completedIds: nextCompleted,
    bestScores: nextBestScores,
    updatedAt: Date.now(),
  };
  saveProgress(next, storage);
  return next;
}

export function resetProgress(storage: StorageLike | null = getDefaultStorage()): ProgressState {
  if (storage) {
    try {
      storage.removeItem(PROGRESS_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  return createDefaultProgress();
}
