import { describe, it, expect } from "vitest";
import { mergeTranscripts, foldSessionResults } from "@/modules/stt/transcriptMerger";

describe("mergeTranscripts (across sessions)", () => {
  it("appends a new segment with a single space", () => {
    expect(mergeTranscripts("사랑하는 자여", "네 영혼이 잘됨 같이")).toBe("사랑하는 자여 네 영혼이 잘됨 같이");
  });

  it("handles empty sides", () => {
    expect(mergeTranscripts("", "가나다")).toBe("가나다");
    expect(mergeTranscripts("가나다", "  ")).toBe("가나다");
  });

  it("removes a suffix/prefix word overlap at the restart boundary", () => {
    expect(mergeTranscripts("네가 범사에 잘되고", "잘되고 강건하기를")).toBe("네가 범사에 잘되고 강건하기를");
  });

  it("ignores spacing differences when detecting overlap", () => {
    expect(mergeTranscripts("영혼이 잘됨 같이", "잘됨같이 네가")).toBe("영혼이 잘됨 같이 네가");
  });

  it("drops a segment that is already the tail of the transcript", () => {
    expect(mergeTranscripts("네 영혼이 잘됨 같이", "잘됨 같이")).toBe("네 영혼이 잘됨 같이");
  });

  it("uses the new segment when it fully contains the old one as prefix", () => {
    expect(mergeTranscripts("사랑하는 자여", "사랑하는 자여 네 영혼이")).toBe("사랑하는 자여 네 영혼이");
  });

  it("does not treat a one-syllable word as overlap", () => {
    expect(mergeTranscripts("또 너희 속에 계시겠음이라 네", "네 영혼아")).toBe("또 너희 속에 계시겠음이라 네 네 영혼아");
  });

  it("does not rewrite across sessions even if the start looks similar", () => {
    expect(mergeTranscripts("무엇에든지 참되며", "무엇에든지 경건하며")).toBe("무엇에든지 참되며 무엇에든지 경건하며");
  });
});

describe("foldSessionResults (within one recognition session)", () => {
  it("joins normal independent final results", () => {
    expect(foldSessionResults(["사랑하는 자여", "네 영혼이 잘됨 같이"])).toBe("사랑하는 자여 네 영혼이 잘됨 같이");
  });

  it("collapses the Android cumulative duplicate bug (A, A B, A B C)", () => {
    expect(
      foldSessionResults(["사랑하는 자여", "사랑하는 자여 네 영혼이", "사랑하는 자여 네 영혼이 잘됨 같이"]),
    ).toBe("사랑하는 자여 네 영혼이 잘됨 같이");
  });

  it("collapses exact repeated finals", () => {
    expect(foldSessionResults(["하나님이 세상을", "하나님이 세상을", "이처럼 사랑하사"])).toBe(
      "하나님이 세상을 이처럼 사랑하사",
    );
  });

  it("accepts a cumulative rewrite that revises an earlier word", () => {
    expect(foldSessionResults(["사랑하는 자여 니 영혼이", "사랑하는 자여 네 영혼이 잘됨 같이"])).toBe(
      "사랑하는 자여 네 영혼이 잘됨 같이",
    );
  });

  it("skips empty results", () => {
    expect(foldSessionResults(["", "  가나다 ", ""])).toBe("가나다");
  });
});
