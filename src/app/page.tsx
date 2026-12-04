import Link from "next/link";
import { verses } from "@/modules/bible";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <h1 className="text-2xl font-bold">성경 암송</h1>
      <p className="text-stone-600">
        {verses.length}구절 데이터가 준비되었습니다. 암송 화면은 2단계(UI)에서 완성됩니다.
      </p>
      <Link
        href="/stt-lab"
        className="rounded-2xl bg-stone-900 px-5 py-4 text-center text-lg font-semibold text-white active:scale-[0.98]"
      >
        음성인식 실험실 열기
      </Link>
    </main>
  );
}
