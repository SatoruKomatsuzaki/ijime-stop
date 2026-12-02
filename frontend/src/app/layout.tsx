import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ijime (ijime Stop) | あんしん記録・サポートノート",
  description:
    "いじめ・ハラスメントに悩む本人や家族が、スマホやPCを開いて安心して記録でき、学校・教育委員会・専門機関へ渡せる客観レポートをつくれるサポートノート。",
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
