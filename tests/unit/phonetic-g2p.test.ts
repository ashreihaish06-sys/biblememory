import { describe, it, expect } from "vitest";
import { phoneticKey, phoneticEqual } from "@/modules/grader/phoneticNormalizer";
import { gradeRecitation, PASS_THRESHOLD } from "@/modules/grader";
import versesJson from "@/modules/bible/verses.json";
import type { Verse } from "@/modules/bible/parser";

const verses = versesJson as Verse[];
const byRef = (ref: string) => verses.find((v) => v.reference === ref)!;

describe("Korean connected-speech G2P phoneticNormalizer", () => {
  it("normalizes liaison (연음: 믿음은→미드믄, 없은즉→업쓴즉, 삶이→살미)", () => {
    expect(phoneticKey("믿음은")).toBe(phoneticKey("미드믄"));
    expect(phoneticKey("없은즉")).toBe(phoneticKey("업쓴즉"));
    expect(phoneticKey("삶이")).toBe(phoneticKey("살미"));
  });

  it("normalizes nasalization (비음화: 있는→인는, 능력→능녁, 받는→반는, 합력→함녁)", () => {
    expect(phoneticKey("있는")).toBe(phoneticKey("인는"));
    expect(phoneticKey("능력")).toBe(phoneticKey("능녁"));
    expect(phoneticKey("받는")).toBe(phoneticKey("반는"));
    expect(phoneticKey("합력")).toBe(phoneticKey("함녁"));
    expect(phoneticKey("없는")).toBe(phoneticKey("엄는"));
  });

  it("normalizes liquidization (유음화: 진리→질리, 신령한→실령한, 칼날→칼랄)", () => {
    expect(phoneticKey("진리")).toBe(phoneticKey("질리"));
    expect(phoneticKey("신령한")).toBe(phoneticKey("실령한"));
    expect(phoneticKey("칼날")).toBe(phoneticKey("칼랄"));
  });

  it("normalizes ㅎ coalescence and deletion (ㅎ 축약·탈락: 박혔나니→바켠나니, 옳으며→오르며)", () => {
    expect(phoneticKey("박혔나니")).toBe(phoneticKey("바켠나니"));
    expect(phoneticKey("옳으며")).toBe(phoneticKey("오르며"));
    expect(phoneticKey("많도다")).toBe(phoneticKey("만토다"));
    expect(phoneticKey("그렇지")).toBe(phoneticKey("그러치"));
    expect(phoneticKey("쌓을")).toBe(phoneticKey("싸을"));
    expect(phoneticKey("않으면")).toBe(phoneticKey("아느면"));
    expect(phoneticKey("않고")).toBe(phoneticKey("안코"));
    expect(phoneticKey("못하게")).toBe(phoneticKey("모타게"));
  });

  it("allows particle and vowel '의' pronunciations (그리스도의↔그리스도에, 주의↔주에/주이)", () => {
    expect(phoneticEqual("그리스도의", "그리스도에")).toBe(true);
    expect(phoneticEqual("그리스도에", "그리스도의")).toBe(true);
    expect(phoneticEqual("주의", "주에")).toBe(true);
    expect(phoneticEqual("주의", "주이")).toBe(true);
    expect(phoneticEqual("주에", "주의")).toBe(true);
    expect(phoneticEqual("주이", "주의")).toBe(true);
    expect(phoneticEqual("너희", "너히")).toBe(true);
    // 어두 '의'는 '에'와 혼동하지 않음
    expect(phoneticEqual("의인", "에인")).toBe(false);
  });

  it("normalizes palatalization within words (구개음화: 같이→가치, 굳이→구지)", () => {
    expect(phoneticKey("같이")).toBe(phoneticKey("가치"));
    expect(phoneticKey("굳이")).toBe(phoneticKey("구지"));
  });
});

describe("gradeRecitation with sentence-level connected-speech G2P", () => {
  it("passes Hebrews 11:1 when transcribed phonetically as spoken", () => {
    const ref = byRef("히브리서 11:1").text;
    const hyp = "미드믄 바라는 걷뜨레 실상이요 보이지 안는 걷뜨레 증거니";
    const result = gradeRecitation(ref, hyp, { useConfusionDict: false });
    expect(result.score).toBeGreaterThanOrEqual(0.94);
    expect(result.passed).toBe(true);
    expect(result.words.every((w) => w.status === "correct" || w.status === "similar")).toBe(true);
  });

  it("grades 박혔나니↔바켠나니 and 옳으며↔오르며 without wrong word penalties", () => {
    const r1 = gradeRecitation(
      "내가 그리스도와 함께 십자가에 못 박혔나니",
      "내가 그리스도와 함께 십자가에 못 바켠나니",
      { useConfusionDict: false },
    );
    expect(r1.passed).toBe(true);
    expect(r1.score).toBeGreaterThanOrEqual(0.98);
    expect(r1.words.find((w) => w.text === "박혔나니")?.status).toBe("similar");

    const r2 = gradeRecitation("무엇에든지 참되며 무엇에든지 옳으며", "무어세든지 참되며 무어세든지 오르며", {
      useConfusionDict: false,
    });
    expect(r2.passed).toBe(true);
    expect(r2.score).toBeGreaterThanOrEqual(0.96);
    expect(r2.words.find((w) => w.text === "옳으며")?.status).toBe("similar");
  });

  it("passes sentences combining liaison, nasalization, liquidization, and '의' variants", () => {
    const ref = "그리스도의 말씀과 주의 이름으로 진리의 영과 구원을 받는 하나님의 능력이라 세상에 있는 자보다 크심이라";
    const hyp1 = "그리스도에 말씀과 주에 이름으로 질리에 영과 구워늘 반는 하나님에 능녁이라 세상에 인는 자보다 크시미라";
    const hyp2 = "그리스도에 말씀과 주이 이름으로 질리이 영과 구워늘 반는 하나님이 능녁이라 세상에 인는 자보다 크시미라";

    const res1 = gradeRecitation(ref, hyp1, { useConfusionDict: false });
    const res2 = gradeRecitation(ref, hyp2, { useConfusionDict: false });

    expect(res1.score).toBeGreaterThanOrEqual(PASS_THRESHOLD);
    expect(res1.passed).toBe(true);
    expect(res1.words.every((w) => w.status !== "wrong" && w.status !== "missing")).toBe(true);

    expect(res2.score).toBeGreaterThanOrEqual(PASS_THRESHOLD);
    expect(res2.passed).toBe(true);
    expect(res2.words.every((w) => w.status !== "wrong" && w.status !== "missing")).toBe(true);
  });
});
