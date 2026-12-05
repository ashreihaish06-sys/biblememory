import { describe, expect, it } from "vitest";
import {
  PROGRESS_STORAGE_KEY,
  createDefaultProgress,
  loadProgress,
  recordAttempt,
  resetProgress,
  setCurrentVerse,
  type StorageLike,
} from "@/modules/storage/progressStore";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe("progressStore", () => {
  it("SSR 환경(storage=null)에서도 안전하게 기본 진도를 반환한다", () => {
    const p = loadProgress(null);
    expect(p).toEqual(createDefaultProgress());
    expect(p.currentVerseId).toBe(1);
    expect(p.completedIds).toEqual([]);
  });

  it("현재 구절 변경과 저장·복원이 정상 동작하며 범위를 벗어나면 1로 보정한다", () => {
    const storage = createMemoryStorage();
    let state = loadProgress(storage);
    state = setCurrentVerse(state, 12, storage);
    expect(loadProgress(storage).currentVerseId).toBe(12);

    state = setCurrentVerse(state, 999, storage);
    expect(state.currentVerseId).toBe(1);
  });

  it("암송 시도 기록 시 최고 점수를 유지하고 통과한 구절만 오름차순 완료 목록에 추가한다", () => {
    const storage = createMemoryStorage();
    let state = loadProgress(storage);

    // 1차 시도: 78.5% 미달
    state = recordAttempt(state, 5, 0.785, false, storage);
    expect(state.completedIds).toEqual([]);
    expect(state.bestScores[5]).toBe(78.5);

    // 2차 시도: 94.2% 통과
    state = recordAttempt(state, 5, 0.942, true, storage);
    expect(state.completedIds).toEqual([5]);
    expect(state.bestScores[5]).toBe(94.2);

    // 3차 시도: 89% 통과여도 최고 점수(94.2%)가 떨어지지 않음
    state = recordAttempt(state, 5, 0.89, true, storage);
    expect(state.completedIds).toEqual([5]);
    expect(state.bestScores[5]).toBe(94.2);

    // 앞 번호 구절 통과 시 오름차순 정렬 유지
    state = recordAttempt(state, 2, 0.91, true, storage);
    expect(loadProgress(storage).completedIds).toEqual([2, 5]);
  });

  it("손상된 JSON이나 비정상 필드가 저장되어 있어도 안전하게 복구한다", () => {
    const storage = createMemoryStorage();
    storage.setItem(PROGRESS_STORAGE_KEY, "{broken json");
    expect(loadProgress(storage)).toEqual(createDefaultProgress());

    storage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({
        currentVerseId: -3,
        completedIds: [50, 1, 50, 99, "bad"],
        bestScores: { "1": 105, "2": 88.44, "999": 50 },
      }),
    );
    const loaded = loadProgress(storage);
    expect(loaded.currentVerseId).toBe(1);
    expect(loaded.completedIds).toEqual([1, 50]);
    expect(loaded.bestScores).toEqual({ 1: 100, 2: 88.4 });
  });

  it("resetProgress 호출 시 저장된 진도를 초기화한다", () => {
    const storage = createMemoryStorage();
    let state = loadProgress(storage);
    state = recordAttempt(state, 1, 0.95, true, storage);
    state = setCurrentVerse(state, 2, storage);
    expect(loadProgress(storage).completedIds).toEqual([1]);

    const cleared = resetProgress(storage);
    expect(cleared).toEqual(createDefaultProgress());
    expect(loadProgress(storage)).toEqual(createDefaultProgress());
  });
});
