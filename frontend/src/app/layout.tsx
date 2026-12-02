import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "iijime (SafeNote Sentry) | 改ざん不能な証拠保全・説明責任プラットフォーム",
  description:
    "いじめ・ハラスメントを構造的に撲滅するためのオープンソース証拠保全＆公的エスカレーション基盤。私刑・晒しを排し、60秒リングバッファとSHA-256ハッシュチェーンで当事者を守ります。",
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body className="min-h-screen flex flex-col">{children}</body>
    </html>
  );
}
