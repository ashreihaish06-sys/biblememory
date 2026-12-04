import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseVerses } from "@/modules/bible/parser";
import versesJson from "@/modules/bible/verses.json";

const DATA_FILE = path.resolve(__dirname, "../../data/조용기목사_성경암송_50구절.txt");
const raw = fs.readFileSync(DATA_FILE, "utf8");

describe("parseVerses", () => {
  it("parses all 50 verses with sequential ids", () => {
    const verses = parseVerses(raw);
    expect(verses).toHaveLength(50);
    expect(verses.map((v) => v.id)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  });

  it("splits reference into book, chapter and verse range", () => {
    const verses = parseVerses(raw);
    expect(verses[0]).toMatchObject({
      id: 1,
      reference: "요한삼서 1:2",
      book: "요한삼서",
      chapter: 1,
      verseRange: "2",
      text: "사랑하는 자여 네 영혼이 잘됨 같이 네가 범사에 잘되고 강건하기를 내가 간구하노라",
    });
    expect(verses[20]).toMatchObject({ reference: "시편 1:1-3", book: "시편", verseRange: "1-3" });
    expect(verses[35].book).toBe("데살로니가전서");
  });

  it("produces identical output for CRLF, LF and BOM input", () => {
    const lf = raw.replace(/\r\n/g, "\n");
    const crlf = lf.replace(/\n/g, "\r\n");
    expect(parseVerses("\uFEFF" + crlf)).toEqual(parseVerses(lf));
  });

  it("rejects a block without body text", () => {
    expect(() => parseVerses("1. 요한삼서 1:2\n")).toThrow(/본문/);
  });

  it("rejects non-sequential numbering", () => {
    expect(() => parseVerses("1. 요한삼서 1:2\n가나다\n\n3. 요한복음 3:16\n라마바")).toThrow(/번호/);
  });

  it("keeps the bundled verses.json in sync with the data file", () => {
    expect(versesJson).toEqual(parseVerses(raw));
  });
});
