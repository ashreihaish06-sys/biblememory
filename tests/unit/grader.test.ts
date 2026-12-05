import { describe, it, expect } from "vitest";
import { gradeRecitation, PASS_THRESHOLD } from "@/modules/grader";
import { decomposeSyllable, jamoDistance } from "@/modules/grader/hangulJamo";
import { phoneticKey } from "@/modules/grader/phoneticNormalizer";
import { applyConfusionDict } from "@/modules/grader/bibleConfusionDict";
import { PassStabilizer } from "@/modules/grader/passStabilizer";
import versesJson from "@/modules/bible/verses.json";
import type { Verse } from "@/modules/bible/parser";

const verses = versesJson as Verse[];
const byRef = (ref: string) => verses.find((v) => v.reference === ref)!;

describe("hangulJamo", () => {
  it("decomposes a syllable into cho/jung/jong", () => {
    expect(decomposeSyllable("한")).toEqual(["ㅎ", "ㅏ", "ㄴ"]);
    expect(decomposeSyllable("가")).toEqual(["ㄱ", "ㅏ", ""]);
    expect(decomposeSyllable("A")).toBeNull();
  });

  it("measures jamo distance between syllables", () => {
    expect(jamoDistance("은", "은")).toBe(0);
    expect(jamoDistance("택", "텍")).toBe(1);
    expect(jamoDistance("가", "나")).toBe(1);
    expect(jamoDistance("가", "힘")).toBe(3);
  });
});

describe("phoneticNormalizer", () => {
  it("treats ㅐ/ㅔ and ㅚ/ㅙ/ㅞ as the same sound", () => {
    expect(phoneticKey("네")).toBe(phoneticKey("내"));
    expect(phoneticKey("왜")).toBe(phoneticKey("외"));
    expect(phoneticKey("웨")).toBe(phoneticKey("외"));
  });

  it("maps final consonants to their representative sound", () => {
    expect(phoneticKey("낮")).toBe(phoneticKey("낟"));
    expect(phoneticKey("앞")).toBe(phoneticKey("압"));
    expect(phoneticKey("밖")).toBe(phoneticKey("박"));
  });
});

describe("bibleConfusionDict", () => {
  it("corrects known archaic misrecognitions only when the reference contains the target", () => {
    const ref = byRef("요한복음 14:16-17").text;
    expect(applyConfusionDict("다른 보회사를 너희에게", ref)).toBe("다른 보혜사를 너희에게");
    expect(applyConfusionDict("다른 보회사를", "상관없는 본문")).toBe("다른 보회사를");
  });
});

describe("gradeRecitation", () => {
  it("passes every one of the 50 verses at 100% when recited exactly", () => {
    for (const v of verses) {
      const r = gradeRecitation(v.text, v.text);
      expect(r.score, v.reference).toBe(1);
      expect(r.passed, v.reference).toBe(true);
    }
  });

  it("ignores spacing and punctuation differences", () => {
    const ref = byRef("요한삼서 1:2").text;
    const hyp = "사랑하는 자여, 네 영혼이 잘됨같이 네가 범사에 잘 되고 강건하기를 내가 간구하노라.";
    expect(gradeRecitation(ref, hyp).score).toBe(1);
  });

  it("passes with typical STT archaic misrecognitions", () => {
    const ref = byRef("시편 103:2-3").text;
    const hyp = "내 영혼아 여호와를 성축하며 그의 모든 은텍을 잊지 말지어다 그가 니 모든 죄악을 사하시며 네 모든 병을 고치시며";
    const r = gradeRecitation(ref, hyp);
    expect(r.score).toBeGreaterThanOrEqual(PASS_THRESHOLD);
    expect(r.passed).toBe(true);
  });

  it("passes when the reference (장절) is spoken before the body", () => {
    const v = byRef("요한삼서 1:2");
    const r = gradeRecitation(v.text, "요한삼서 1장 2절 " + v.text);
    expect(r.score).toBe(1);
    expect(r.passed).toBe(true);
  });

  it("fails when about 30% of the verse is omitted", () => {
    const v = byRef("시편 1:1-3");
    const words = v.text.split(" ");
    const cut = Math.round(words.length * 0.3);
    const hyp = [...words.slice(0, 10), ...words.slice(10 + cut)].join(" ");
    const r = gradeRecitation(v.text, hyp);
    expect(r.score).toBeLessThan(PASS_THRESHOLD);
    expect(r.passed).toBe(false);
    expect(r.words.some((w) => w.status === "missing")).toBe(true);
  });

  it("fails when a different verse is recited", () => {
    const r = gradeRecitation(byRef("요한복음 3:16").text, byRef("시편 23:4").text);
    expect(r.score).toBeLessThan(0.5);
    expect(r.passed).toBe(false);
  });

  it("does not pass before the end of the verse is reached", () => {
    const v = byRef("요한복음 3:16");
    const words = v.text.split(" ");
    const r = gradeRecitation(v.text, words.slice(0, -3).join(" "));
    expect(r.reachedEnd).toBe(false);
    expect(r.passed).toBe(false);
  });

  it("does not mark reachedEnd true when only the first half ending with a repeated phrase is spoken", () => {
    const v = byRef("마가복음 11:23-24");
    const firstHalf =
      "내가 진실로 너희에게 이르노니 누구든지 이 산더러 들리어 바다에 던져지라 하며 그 말하는 것이 이루어질 줄 믿고 마음에 의심하지 아니하면 그대로 되리라";
    const r = gradeRecitation(v.text, firstHalf);
    expect(r.reachedEnd).toBe(false);
    expect(r.passed).toBe(false);
  });

  it("marks per-word status as correct, similar and missing", () => {
    const ref = "내 영혼아 여호와를 송축하며";
    const r = gradeRecitation(ref, "내 영혼아 송축하며", { useConfusionDict: false });
    expect(r.words.map((w) => w.status)).toEqual(["correct", "correct", "missing", "correct"]);
    const r2 = gradeRecitation("그의 모든 은택을", "그의 모든 은텍을", { useConfusionDict: false });
    expect(r2.words[2].status).toBe("similar");
  });

  it("reports progress through the verse", () => {
    const v = byRef("요한복음 3:16");
    const half = v.text.slice(0, Math.floor(v.text.length / 2));
    const r = gradeRecitation(v.text, half);
    expect(r.progress).toBeGreaterThan(0.4);
    expect(r.progress).toBeLessThan(0.6);
  });

  it("returns zero for empty input", () => {
    const r = gradeRecitation("하나님이 세상을", "");
    expect(r.score).toBe(0);
    expect(r.passed).toBe(false);
    expect(r.verdictLabel).toBe("한 번 더");
  });

  it("returns verdictLabel 통과 on pass and 한 번 더 when below threshold", () => {
    const v = byRef("요한삼서 1:2");
    expect(gradeRecitation(v.text, v.text).verdictLabel).toBe("통과");
    expect(gradeRecitation(v.text, "사랑하는 자여 네 영혼이").verdictLabel).toBe("한 번 더");
  });
});

describe("PassStabilizer", () => {
  it("confirms a pass only after it stays passing for the stable window", () => {
    const s = new PassStabilizer(600);
    expect(s.update(true, 1000)).toBe(false);
    expect(s.update(true, 1500)).toBe(false);
    expect(s.update(true, 1600)).toBe(true);
  });

  it("resets when the pass condition drops", () => {
    const s = new PassStabilizer(600);
    s.update(true, 0);
    s.update(false, 300);
    expect(s.update(true, 700)).toBe(false);
    expect(s.update(true, 1300)).toBe(true);
  });

  it("confirms immediately when told the input is final", () => {
    const s = new PassStabilizer(600);
    expect(s.update(true, 0, { final: true })).toBe(true);
  });
});
