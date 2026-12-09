import { describe, expect, it } from "vitest";
import { addCustomVerse, deleteCustomVerse } from "@/modules/storage/customVersesStore";
import {
  PROGRESS_STORAGE_KEY,
  createDefaultProgress,
  loadProgress,
  recordAttempt,
  removeVerseProgress,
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

  it("사용자가 추가한 구절(51번 이후)도 현재 구절 설정, 완료 기록, 복원이 정상 동작한다", () => {
    const storage = createMemoryStorage();
    const v51 = addCustomVerse({ reference: "시편 23:1", text: "여호와는 나의 목자시니" }, storage);
    const v52 = addCustomVerse({ reference: "시편 23:2", text: "그가 나를 푸른 풀밭에 누이시며" }, storage);

    let state = loadProgress(storage);
    state = setCurrentVerse(state, v51.id, storage);
    expect(state.currentVerseId).toBe(51);

    state = recordAttempt(state, 3, 0.92, true, storage);
    state = recordAttempt(state, v52.id, 0.964, true, storage);
    state = recordAttempt(state, v51.id, 0.81, false, storage);

    const reloaded = loadProgress(storage);
    expect(reloaded.currentVerseId).toBe(51);
    expect(reloaded.completedIds).toEqual([3, 52]);
    expect(reloaded.bestScores[51]).toBe(81);
    expect(reloaded.bestScores[52]).toBe(96.4);
  });

  it("사용자 추가 구절 삭제 시 removeVerseProgress로 완료 기록·점수·현재 구절을 깔끔히 정리한다", () => {
    const storage = createMemoryStorage();
    const v51 = addCustomVerse({ reference: "시편 23:1", text: "여호와는 나의 목자시니" }, storage);
    const v52 = addCustomVerse({ reference: "시편 23:2", text: "그가 나를 푸른 풀밭에 누이시며" }, storage);

    let state = loadProgress(storage);
    state = setCurrentVerse(state, v51.id, storage);
    state = recordAttempt(state, 1, 0.95, true, storage);
    state = recordAttempt(state, v51.id, 0.93, true, storage);
    state = recordAttempt(state, v52.id, 0.9, true, storage);

    deleteCustomVerse(v51.id, storage);
    state = removeVerseProgress(state, v51.id, storage);

    expect(state.currentVerseId).toBe(1);
    expect(state.completedIds).toEqual([1, 52]);
    expect(state.bestScores[51]).toBeUndefined();
    expect(state.bestScores[52]).toBe(90);

    const reloaded = loadProgress(storage);
    expect(reloaded.currentVerseId).toBe(1);
    expect(reloaded.completedIds).toEqual([1, 52]);
    expect(reloaded.bestScores[51]).toBeUndefined();
  });
});
