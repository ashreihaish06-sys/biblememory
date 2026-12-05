"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { verses } from "@/modules/bible";
import {
  createDefaultProgress,
  loadProgress,
  resetProgress,
  type ProgressState,
} from "@/modules/storage/progressStore";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "./Icons";

type FilterTab = "all" | "todo" | "done";

export default function VersesList() {
  const [progress, setProgress] = useState<ProgressState>(createDefaultProgress);
  const [filter, setFilter] = useState<FilterTab>("all");

  useEffect(() => {
    setProgress(loadProgress());
  }, []);

  const completedSet = useMemo(() => new Set(progress.completedIds), [progress.completedIds]);
  const completedCount = progress.completedIds.length;
  const todoCount = verses.length - completedCount;
  const pct = Math.round((completedCount / verses.length) * 100);

  const filteredVerses = useMemo(() => {
    if (filter === "done") return verses.filter((v) => completedSet.has(v.id));
    if (filter === "todo") return verses.filter((v) => !completedSet.has(v.id));
    return verses;
  }, [completedSet, filter]);

  const handleResetAll = () => {
    if (typeof window === "undefined") return;
    const ok = window.confirm("저장된 암송 완료 기록과 최고 점수를 모두 초기화할까요?");
    if (!ok) return;
    setProgress(resetProgress());
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-[#FAF8F4]">
      {/* 상단 고정 헤더 */}
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-[#FAF8F4]/95 px-5 py-4 backdrop-blur">
        <Link
          href="/"
          aria-label="암송 화면으로 돌아가기"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E7E2D8] bg-white text-[#1C1917] active:scale-[0.96]"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </Link>
        <h1 className="text-lg font-bold tracking-tight text-[#1C1917]">50구절 암송 목록</h1>
      </header>

      <main className="flex-1 px-5 pb-12 pt-1">
        {/* 전체 진도 요약 카드 */}
        <section className="mb-4 rounded-3xl bg-[#1E4D3B] p-5 text-white shadow-[0_6px_24px_rgba(30,77,59,0.18)]">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-medium text-[#E8F4EE]">전체 암송 진도</span>
            <span className="font-bold">{pct}%</span>
          </div>
          <p className="mt-1.5 text-2xl font-bold tracking-tight">
            {completedCount} / {verses.length} 구절 완료
          </p>
          <div className="mt-3.5 h-2 overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </section>

        {/* 필터 탭 */}
        <div className="mb-4 flex items-center gap-2" role="tablist" aria-label="구절 필터">
          {(
            [
              ["all", `전체 ${verses.length}`],
              ["todo", `미완료 ${todoCount}`],
              ["done", `완료 ${completedCount}`],
            ] as const
          ).map(([key, label]) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(key)}
                className={`rounded-full px-3.5 py-2 text-[13px] font-bold transition-colors active:scale-[0.97] ${
                  active ? "bg-[#1C1917] text-white" : "bg-[#F2EFE9] text-[#57534E]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* 구절 리스트 */}
        {filteredVerses.length === 0 ? (
          <div className="rounded-2xl border border-[#E7E2D8] bg-white px-5 py-12 text-center text-sm text-[#57534E]">
            {filter === "done"
              ? "아직 완료한 구절이 없습니다. 첫 구절 암송에 도전해 보세요!"
              : "모든 50구절 암송을 완료하셨습니다!"}
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredVerses.map((v) => {
              const done = completedSet.has(v.id);
              const isCurrent = progress.currentVerseId === v.id;
              const best = progress.bestScores[v.id];

              return (
                <li key={v.id}>
                  <Link
                    href={`/?v=${v.id}`}
                    className={`flex items-center gap-3 rounded-2xl bg-white p-3.5 transition-transform active:scale-[0.99] ${
                      isCurrent
                        ? "border-[1.5px] border-[#1E4D3B] shadow-[0_2px_12px_rgba(30,77,59,0.08)]"
                        : "border border-[#E7E2D8]"
                    }`}
                  >
                    {/* 번호 / 완료 배지 */}
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold ${
                        done
                          ? "bg-[#E8F4EE] text-[#059669]"
                          : isCurrent
                            ? "bg-[#1E4D3B] text-white"
                            : "bg-[#F2EFE9] text-[#57534E]"
                      }`}
                    >
                      {done ? <CheckIcon className="h-4 w-4" /> : v.id}
                    </span>

                    {/* 장절 + 본문 미리보기 */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[15px] font-bold text-[#1C1917]">{v.reference}</span>
                        {isCurrent && (
                          <span className="rounded-full bg-[#E8F4EE] px-2 py-0.5 text-[10px] font-bold text-[#1E4D3B]">
                            학습 중
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-[#57534E]">{v.text}</p>
                    </div>

                    {/* 최고 점수 또는 화살표 */}
                    {best !== undefined ? (
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${
                          done ? "bg-[#E8F4EE] text-[#1E4D3B]" : "bg-[#FEF3C7] text-[#B45309]"
                        }`}
                      >
                        {best}%
                      </span>
                    ) : (
                      <ChevronRightIcon className="h-4 w-4 shrink-0 text-[#A8A29E]" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {/* 하단 보조 유틸리티 */}
        <div className="mt-8 flex items-center justify-between border-t border-[#E7E2D8] pt-5 text-xs text-[#57534E]">
          <Link href="/stt-lab" className="underline underline-offset-4">
            음성인식 진단 실험실
          </Link>
          <button
            type="button"
            onClick={handleResetAll}
            className="text-[#A8A29E] underline underline-offset-4 active:text-[#DC2626]"
          >
            진도 초기화
          </button>
        </div>
      </main>
    </div>
  );
}
