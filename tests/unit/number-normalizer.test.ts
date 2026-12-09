import { describe, it, expect } from "vitest";
import { normalizeNumbers, numberToKoreanReadings } from "@/modules/grader/numberNormalizer";
import { gradeRecitation } from "@/modules/grader";

describe("numberNormalizer", () => {
  it("generates both Sino-Korean and Native Korean readings for numbers", () => {
    expect(numberToKoreanReadings("7")).toEqual(expect.arrayContaining(["칠", "일곱"]));
    expect(numberToKoreanReadings("12")).toEqual(expect.arrayContaining(["십이", "열둘", "열두"]));
    expect(numberToKoreanReadings("40")).toEqual(expect.arrayContaining(["사십", "마흔"]));
    expect(numberToKoreanReadings("100")).toEqual(expect.arrayContaining(["백", "일백"]));
  });

  it("normalizes digits to match counterpart Korean readings in context", () => {
    expect(normalizeNumbers("11조", "십일조")).toBe("십일조");
    expect(normalizeNumbers("10일조", "십일조")).toBe("십일조");
    expect(normalizeNumbers("3일", "삼일")).toBe("삼일");
    expect(normalizeNumbers("40", "사십")).toBe("사십");
    expect(normalizeNumbers("7", "일곱")).toBe("일곱");
    expect(normalizeNumbers("7", "칠")).toBe("칠");
    expect(normalizeNumbers("12", "열두")).toBe("열두");
    expect(normalizeNumbers("12", "십이")).toBe("십이");
    expect(normalizeNumbers("100", "백")).toBe("백");
    expect(normalizeNumbers("1,000년", "천 년")).toBe("천년");
    expect(normalizeNumbers("6월 10월", "유월 시월")).toBe("유월 시월");
  });

  it("does not get misled by unrelated common syllables in counterpart", () => {
    expect(normalizeNumbers("요한복음 1장 2절 하나님이 세상을", "하나님이 세상을")).toBe(
      "요한복음 일장 이절 하나님이 세상을",
    );
  });
});

describe("gradeRecitation with Arabic <-> Korean number normalization", () => {
  it("does not penalize STT Arabic digits when reference has Korean numbers", () => {
    expect(gradeRecitation("너희의 온전한 십일조를 창고에 들여", "너희의 온전한 11조를 창고에 들여", { useConfusionDict: false }).score).toBe(1);
    expect(gradeRecitation("사흘이 아니라 삼 일 만에 살아나리라", "사흘이 아니라 3일 만에 살아나리라").score).toBe(1);
    expect(gradeRecitation("사십 주 사십 야를 금식하신 후에", "40주 40야를 금식하신 후에").score).toBe(1);
    expect(gradeRecitation("일곱 번씩 일흔 번까지라도 할지니라", "7번씩 70번까지라도 할지니라").score).toBe(1);
    expect(gradeRecitation("제칠일에 안식하시니라", "제7일에 안식하시니라").score).toBe(1);
    expect(gradeRecitation("열두 제자를 부르사 열둘에게 명하시되", "12제자를 부르사 12에게 명하시되").score).toBe(1);
    expect(gradeRecitation("십이 지파에게 이르노라", "12지파에게 이르노라").score).toBe(1);
    expect(gradeRecitation("삼십 배와 육십 배와 백 배의 결실을 맺었느니라", "30배와 60배와 100배의 결실을 맺었느니라").score).toBe(1);
  });

  it("supports user-added custom verses containing Arabic digits without penalty", () => {
    const customRef = "성경대로 3일 만에 다시 살아나사 12제자에게 보이시고 100배의 열매를 맺으리라";
    const spokenSinoAndNative = "성경대로 삼일 만에 다시 살아나사 열두 제자에게 보이시고 백배의 열매를 맺으리라";
    const result = gradeRecitation(customRef, spokenSinoAndNative);

    expect(result.score).toBe(1);
    expect(result.passed).toBe(true);
    expect(result.words.find((w) => w.text === "3일")?.status).toBe("correct");
    expect(result.words.find((w) => w.text === "12제자에게")?.status).toBe("correct");
    expect(result.words.find((w) => w.text === "100배의")?.status).toBe("correct");

    expect(gradeRecitation("7번 넘어져도 다시 일어나리라", "일곱 번 넘어져도 다시 일어나리라").score).toBe(1);
    expect(gradeRecitation("7년 풍년이 온 땅에 임하리라", "칠 년 풍년이 온 땅에 임하리라").score).toBe(1);
    expect(gradeRecitation("12 광주리에 가득 차리라", "열두 광주리에 가득 차리라").score).toBe(1);
    expect(gradeRecitation("12 사도의 이름이 있더라", "십이 사도의 이름이 있더라").score).toBe(1);
  });
});
