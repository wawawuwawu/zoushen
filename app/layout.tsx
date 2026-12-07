import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "走神",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#4BA8F7",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <meta httpEquiv="Cache-Control" content="no-store" />
        <link
          rel="preload"
          as="image"
          href={`/images/${encodeURIComponent("软件排版.png")}?v=8`}
        />
        <link
          rel="preload"
          as="image"
          href={`/images/${encodeURIComponent("软件排版上.png")}?v=8`}
        />
        <link
          rel="preload"
          as="image"
          href={`/images/${encodeURIComponent("软件排版下.png")}?v=8`}
        />
        <link rel="preload" as="image" href="/splash.webp?v=9" />
        <link rel="preload" as="image" href="/splash2.webp?v=9" />
        <link rel="preload" as="image" href="/splash3.webp?v=9" />
        <link rel="preload" as="image" href="/splash4.webp?v=9" />
        <link rel="preload" as="image" href="/splash5.webp?v=9" />
        <link
          rel="preload"
          as="font"
          href="/fonts/pozhen-oilprint.woff2"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        {/* 本地迫真打字油印體 ZS Oilprint（见 public/fonts/zs-fonts.css） */}
        <link rel="stylesheet" href="/fonts/zs-fonts.css" />
      </head>
      <body className="zs-pixel" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
