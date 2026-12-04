import type { Metadata } from "next";
import SttLab from "./SttLab";

export const metadata: Metadata = { title: "음성인식 실험실 | 성경 암송" };

export default function SttLabPage() {
  return <SttLab />;
}
