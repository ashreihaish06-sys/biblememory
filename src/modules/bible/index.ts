import versesJson from "./verses.json";
import type { Verse } from "./parser";

export type { Verse } from "./parser";

export const verses: readonly Verse[] = versesJson as Verse[];

export function getVerseById(id: number): Verse | undefined {
  return verses.find((v) => v.id === id);
}

/** 본문이 긴 순서대로 상위 n개 (STT 장문 검증용) */
export function longestVerses(n = 5): Verse[] {
  return [...verses].sort((a, b) => b.text.length - a.text.length).slice(0, n);
}
