import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "& you｜安心のきろくノート",
  description:
    "& you — 学校や職場での日々の出来事や気持ちを、子ども・保護者・社会人だれでもそっと安心して記録でき、必要なときに相談窓口へ渡せるシートに整えるきろくノート。",
  openGraph: {
    title: "& you｜安心のきろくノート",
    description:
      "日々の出来事や気持ちをそっと安心して記録でき、必要なときに先生・相談窓口・専門家へ渡せるシートに整えるきろくノート。",
    siteName: "& you",
    locale: "ja_JP",
    type: "website",
  },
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
