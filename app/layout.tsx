import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "UtubetoMD",
  description: "투자 전략 영상 → 백테스트용 문서",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
