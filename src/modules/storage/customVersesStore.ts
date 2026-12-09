import { verses as defaultVerses, type Verse } from "@/modules/bible";

export const CUSTOM_VERSES_STORAGE_KEY = "biblememory:custom-verses:v1";
export const DEFAULT_VERSES_COUNT = defaultVerses.length;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CustomVerseInput {
  reference: string;
  text: string;
}

export interface CustomVerse extends Verse {
  isCustom: true;
  createdAt: number;
  updatedAt: number;
}

export interface VerseEntry extends Verse {
  isCustom: boolean;
}

interface StoredCustomVerseRecord {
  id: number;
  reference: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredCustomVersesPayload {
  nextId: number;
  items: StoredCustomVerseRecord[];
}

export type ValidationResult =
  | { ok: true; reference: string; text: string }
  | { ok: false; field: "reference" | "text"; message: string };

const REFERENCE_RE = /^(.+?)\s+(\d+):(\d+(?:-\d+)?)$/;

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function parseReferenceFields(reference: string): { book: string; chapter: number; verseRange: string } {
  const match = REFERENCE_RE.exec(reference);
  if (!match) {
    return {
      book: reference,
      chapter: 1,
      verseRange: "1",
    };
  }
  const [, book, chapterStr, verseRange] = match;
  return {
    book,
    chapter: Number(chapterStr),
    verseRange,
  };
}

function toCustomVerse(record: StoredCustomVerseRecord): CustomVerse {
  const parsed = parseReferenceFields(record.reference);
  return {
    id: record.id,
    reference: record.reference,
    book: parsed.book,
    chapter: parsed.chapter,
    verseRange: parsed.verseRange,
    text: record.text,
    isCustom: true,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function isCustomVerseId(id: number): boolean {
  return Number.isInteger(id) && id > DEFAULT_VERSES_COUNT;
}

export function validateCustomVerseInput(input: CustomVerseInput): ValidationResult {
  const reference = typeof input.reference === "string" ? normalizeWhitespace(input.reference) : "";
  if (!reference) {
    return {
      ok: false,
      field: "reference",
      message: "장절을 입력해 주세요. (예: 시편 23:1)",
    };
  }

  const text = typeof input.text === "string" ? normalizeWhitespace(input.text) : "";
  if (!text || !/[\p{L}\p{N}]/u.test(text)) {
    return {
      ok: false,
      field: "text",
      message: "암송할 본문을 입력해 주세요.",
    };
  }

  return { ok: true, reference, text };
}

function sanitizePayload(raw: unknown): StoredCustomVersesPayload {
  const minNextId = DEFAULT_VERSES_COUNT + 1;
  if (!raw || typeof raw !== "object") {
    return { nextId: minNextId, items: [] };
  }

  const rawItems = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as Record<string, unknown>).items)
      ? ((raw as Record<string, unknown>).items as unknown[])
      : [];

  const seenIds = new Set<number>();
  const items: StoredCustomVerseRecord[] = [];
  let maxSeenId = DEFAULT_VERSES_COUNT;

  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === "number" ? obj.id : Number.NaN;
    if (!isCustomVerseId(id) || seenIds.has(id)) continue;

    const validated = validateCustomVerseInput({
      reference: typeof obj.reference === "string" ? obj.reference : "",
      text: typeof obj.text === "string" ? obj.text : "",
    });
    if (!validated.ok) continue;

    const createdAt = typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt) ? obj.createdAt : 0;
    const updatedAt = typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : createdAt;

    seenIds.add(id);
    maxSeenId = Math.max(maxSeenId, id);
    items.push({
      id,
      reference: validated.reference,
      text: validated.text,
      createdAt,
      updatedAt,
    });
  }

  const rawNextId = !Array.isArray(raw) ? (raw as Record<string, unknown>).nextId : undefined;
  const candidateNextId =
    typeof rawNextId === "number" && Number.isInteger(rawNextId) ? rawNextId : minNextId;
  const nextId = Math.max(minNextId, maxSeenId + 1, candidateNextId);

  return { nextId, items };
}

function loadPayload(storage: StorageLike | null): StoredCustomVersesPayload {
  const minNextId = DEFAULT_VERSES_COUNT + 1;
  if (!storage) return { nextId: minNextId, items: [] };
  try {
    const raw = storage.getItem(CUSTOM_VERSES_STORAGE_KEY);
    if (!raw) return { nextId: minNextId, items: [] };
    return sanitizePayload(JSON.parse(raw));
  } catch {
    return { nextId: minNextId, items: [] };
  }
}

function savePayload(payload: StoredCustomVersesPayload, storage: StorageLike | null): void {
  if (!storage) return;
  try {
    storage.setItem(CUSTOM_VERSES_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // 프라이빗 브라우징이나 저장소 용량 초과 시 앱 중단 방지
  }
}

export function loadCustomVerses(storage: StorageLike | null = getDefaultStorage()): CustomVerse[] {
  return loadPayload(storage).items.map(toCustomVerse);
}

export function addCustomVerse(
  input: CustomVerseInput,
  storage: StorageLike | null = getDefaultStorage(),
): CustomVerse {
  const validated = validateCustomVerseInput(input);
  if (!validated.ok) {
    throw new Error(validated.message);
  }

  const payload = loadPayload(storage);
  const now = Date.now();
  const record: StoredCustomVerseRecord = {
    id: payload.nextId,
    reference: validated.reference,
    text: validated.text,
    createdAt: now,
    updatedAt: now,
  };

  const nextPayload: StoredCustomVersesPayload = {
    nextId: payload.nextId + 1,
    items: [...payload.items, record],
  };
  savePayload(nextPayload, storage);
  return toCustomVerse(record);
}

export function updateCustomVerse(
  id: number,
  input: CustomVerseInput,
  storage: StorageLike | null = getDefaultStorage(),
): CustomVerse {
  if (!isCustomVerseId(id)) {
    throw new Error("기본 50구절은 수정할 수 없습니다.");
  }

  const validated = validateCustomVerseInput(input);
  if (!validated.ok) {
    throw new Error(validated.message);
  }

  const payload = loadPayload(storage);
  const index = payload.items.findIndex((item) => item.id === id);
  if (index === -1) {
    throw new Error(`수정할 사용자 구절(ID: ${id})을 찾을 수 없습니다.`);
  }

  const existing = payload.items[index];
  const updatedRecord: StoredCustomVerseRecord = {
    ...existing,
    reference: validated.reference,
    text: validated.text,
    updatedAt: Date.now(),
  };

  const nextItems = [...payload.items];
  nextItems[index] = updatedRecord;
  savePayload({ ...payload, items: nextItems }, storage);
  return toCustomVerse(updatedRecord);
}

export function deleteCustomVerse(
  id: number,
  storage: StorageLike | null = getDefaultStorage(),
): CustomVerse[] {
  if (!isCustomVerseId(id)) {
    throw new Error("기본 50구절은 삭제할 수 없습니다.");
  }

  const payload = loadPayload(storage);
  const exists = payload.items.some((item) => item.id === id);
  if (!exists) {
    throw new Error(`삭제할 사용자 구절(ID: ${id})을 찾을 수 없습니다.`);
  }

  const nextItems = payload.items.filter((item) => item.id !== id);
  savePayload({ ...payload, items: nextItems }, storage);
  return nextItems.map(toCustomVerse);
}

const DEFAULT_VERSE_ENTRIES: readonly VerseEntry[] = defaultVerses.map((v) => ({
  ...v,
  isCustom: false,
}));

export function mergeVerses(customVerses: readonly CustomVerse[]): VerseEntry[] {
  if (customVerses.length === 0) {
    return [...DEFAULT_VERSE_ENTRIES];
  }
  return [...DEFAULT_VERSE_ENTRIES, ...customVerses];
}

export function loadAllVerses(storage: StorageLike | null = getDefaultStorage()): VerseEntry[] {
  return mergeVerses(loadCustomVerses(storage));
}

export function findVerseInList(allVerses: readonly VerseEntry[], id: number): VerseEntry | undefined {
  return allVerses.find((v) => v.id === id);
}
