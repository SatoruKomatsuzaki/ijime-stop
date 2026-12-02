import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "momy &｜安心のきろくノート",
  description:
    "momy & — 日々の出来事や気持ちをそっと安心して記録でき、必要なときに相談機関へ渡せる公式レポートに整えるきろくノート。",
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
