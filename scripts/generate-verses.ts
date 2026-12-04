/**
 * data/*.txt → src/modules/bible/verses.json 정적 번들 생성기.
 * Vercel 런타임에서 파일 시스템 접근 없이 데이터를 쓰기 위해 빌드 전에 실행된다.
 */
import fs from "node:fs";
import path from "node:path";
import { parseVerses } from "../src/modules/bible/parser";

const root = path.resolve(__dirname, "..");
const src = path.join(root, "data", "조용기목사_성경암송_50구절.txt");
const out = path.join(root, "src", "modules", "bible", "verses.json");

const verses = parseVerses(fs.readFileSync(src, "utf8"));
const json = JSON.stringify(verses, null, 2) + "\n";
const prev = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
if (prev !== json) {
  fs.writeFileSync(out, json, "utf8");
  console.log(`verses.json updated (${verses.length} verses)`);
} else {
  console.log(`verses.json up to date (${verses.length} verses)`);
}
