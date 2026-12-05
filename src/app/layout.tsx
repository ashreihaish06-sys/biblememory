import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "성경 암송",
    template: "%s · 성경 암송",
  },
  description: "음성인식으로 50구절 성경 말씀을 암송하고 88% 기준으로 자동 채점합니다.",
  applicationName: "성경 암송",
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "성경 암송",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#faf8f4",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-dvh bg-[#FAF8F4] text-[#1C1917] antialiased">{children}</body>
    </html>
  );
}
