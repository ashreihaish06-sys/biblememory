import { describe, expect, it } from "vitest";
import {
  CUSTOM_VERSES_STORAGE_KEY,
  DEFAULT_VERSES_COUNT,
  addCustomVerse,
  deleteCustomVerse,
  findVerseInList,
  isCustomVerseId,
  loadAllVerses,
  loadCustomVerses,
  mergeVerses,
  updateCustomVerse,
  validateCustomVerseInput,
} from "@/modules/storage/customVersesStore";
import type { StorageLike } from "@/modules/storage/progressStore";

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

describe("customVersesStore", () => {
  it("SSR 환경(storage=null)에서도 안전하게 빈 사용자 목록과 기본 50구절 통합 목록을 반환한다", () => {
    expect(loadCustomVerses(null)).toEqual([]);
    const all = loadAllVerses(null);
    expect(all).toHaveLength(DEFAULT_VERSES_COUNT);
    expect(all[0]?.id).toBe(1);
    expect(all[0]?.isCustom).toBe(false);
    expect(all[49]?.id).toBe(50);
    expect(all[49]?.isCustom).toBe(false);
  });

  it("사용자 구절 추가 시 51번부터 고유 ID를 부여하고 기본 50구절 뒤에 통합한다", () => {
    const storage = createMemoryStorage();

    const v51 = addCustomVerse(
      {
        reference: "  시편   23:1 ",
        text: "  여호와는 나의 목자시니\n내게 부족함이 없으리로다  ",
      },
      storage,
    );

    const v52 = addCustomVerse(
      {
        reference: "빌립보서 4장 13절",
        text: "내게 능력 주시는 자 안에서 내가 모든 것을 할 수 있느니라",
      },
      storage,
    );

    expect(v51.id).toBe(51);
    expect(v51.isCustom).toBe(true);
    expect(v51.reference).toBe("시편 23:1");
    expect(v51.book).toBe("시편");
    expect(v51.chapter).toBe(23);
    expect(v51.verseRange).toBe("1");
    expect(v51.text).toBe("여호와는 나의 목자시니 내게 부족함이 없으리로다");

    expect(v52.id).toBe(52);
    expect(v52.reference).toBe("빌립보서 4장 13절");
    expect(isCustomVerseId(50)).toBe(false);
    expect(isCustomVerseId(51)).toBe(true);

    const custom = loadCustomVerses(storage);
    expect(custom.map((v) => v.id)).toEqual([51, 52]);

    const all = loadAllVerses(storage);
    expect(all).toHaveLength(52);
    expect(all[49]?.id).toBe(50);
    expect(all[50]?.id).toBe(51);
    expect(all[51]?.id).toBe(52);
    expect(findVerseInList(all, 51)?.reference).toBe("시편 23:1");
  });

  it("중간 또는 마지막 구절을 삭제한 뒤 새로 추가해도 기존 ID와 충돌하지 않는 고유 ID를 부여한다", () => {
    const storage = createMemoryStorage();
    addCustomVerse({ reference: "시편 23:1", text: "여호와는 나의 목자시니" }, storage); // 51
    addCustomVerse({ reference: "시편 23:2", text: "그가 나를 푸른 풀밭에 누이시며" }, storage); // 52

    const remaining = deleteCustomVerse(52, storage);
    expect(remaining.map((v) => v.id)).toEqual([51]);

    const v53 = addCustomVerse({ reference: "시편 23:3", text: "내 영혼을 소생시키시고" }, storage);
    expect(v53.id).toBe(53);
    expect(loadCustomVerses(storage).map((v) => v.id)).toEqual([51, 53]);
  });

  it("사용자 구절을 수정하면 ID는 유지되고 장절과 본문이 갱신된다", () => {
    const storage = createMemoryStorage();
    const added = addCustomVerse({ reference: "시편 23:1", text: "여호와는 나의 목자시니" }, storage);

    const updated = updateCustomVerse(
      added.id,
      {
        reference: "시편 23:1-2",
        text: "여호와는 나의 목자시니 내게 부족함이 없으리로다 그가 나를 푸른 풀밭에 누이시며",
      },
      storage,
    );

    expect(updated.id).toBe(51);
    expect(updated.reference).toBe("시편 23:1-2");
    expect(updated.verseRange).toBe("1-2");
    expect(loadCustomVerses(storage)[0]?.text).toContain("푸른 풀밭에");
  });

  it("빈 장절이나 빈 본문은 검증 실패 처리하고 저장을 거부한다", () => {
    const storage = createMemoryStorage();

    expect(validateCustomVerseInput({ reference: "   ", text: "본문" }).ok).toBe(false);
    expect(validateCustomVerseInput({ reference: "시편 23:1", text: "   " }).ok).toBe(false);
    expect(validateCustomVerseInput({ reference: "시편 23:1", text: "...!?" }).ok).toBe(false);

    expect(() => addCustomVerse({ reference: "", text: "본문" }, storage)).toThrow();
    expect(() => addCustomVerse({ reference: "시편 23:1", text: "  " }, storage)).toThrow();
    expect(loadCustomVerses(storage)).toEqual([]);
  });

  it("기본 50구절(ID 1~50)이나 존재하지 않는 구절은 수정·삭제할 수 없다", () => {
    const storage = createMemoryStorage();

    expect(() => updateCustomVerse(1, { reference: "창세기 1:1", text: "수정 시도" }, storage)).toThrow();
    expect(() => deleteCustomVerse(50, storage)).toThrow();
    expect(() => updateCustomVerse(999, { reference: "시편 1:1", text: "없는 구절" }, storage)).toThrow();
    expect(() => deleteCustomVerse(999, storage)).toThrow();
  });

  it("손상된 JSON이나 비정상 데이터가 저장되어 있어도 안전하게 복구한다", () => {
    const storage = createMemoryStorage();
    storage.setItem(CUSTOM_VERSES_STORAGE_KEY, "{broken");
    expect(loadCustomVerses(storage)).toEqual([]);

    storage.setItem(
      CUSTOM_VERSES_STORAGE_KEY,
      JSON.stringify({
        nextId: 10,
        items: [
          { id: 10, reference: "잘못된 기본범위 ID", text: "무시되어야 함" },
          { id: 55, reference: "시편 119:105", text: "주의 말씀은 내 발에 등이요 내 길에 빛이니이다" },
          { id: 55, reference: "중복 ID", text: "무시되어야 함" },
          { id: 56, reference: "", text: "빈 장절" },
        ],
      }),
    );

    const loaded = loadCustomVerses(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.id).toBe(55);

    const next = addCustomVerse({ reference: "요한복음 1:1", text: "태초에 말씀이 계시니라" }, storage);
    expect(next.id).toBe(56);
    expect(mergeVerses(loadCustomVerses(storage))).toHaveLength(52);
  });
});
