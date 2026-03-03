import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OCR 文字提取工具",
  description: "支持图片与 PDF 文字提取的现代化 Web 应用",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-gray-50 text-gray-900 antialiased">
        {children}
      </body>
    </html>
  );
}
