import { Suspense } from "react";
import RecitationApp from "@/components/RecitationApp";

function LoadingFallback() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center bg-[#FAF8F4] px-6 text-sm text-[#57534E]">
      말씀을 불러오는 중...
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <RecitationApp />
    </Suspense>
  );
}
