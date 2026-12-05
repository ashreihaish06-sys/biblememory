import type { Metadata } from "next";
import VersesList from "@/components/VersesList";

export const metadata: Metadata = {
  title: "50구절 목록",
  description: "성경 암송 50구절 전체 목록과 암송 완료 진도를 확인합니다.",
};

export default function VersesPage() {
  return <VersesList />;
}
