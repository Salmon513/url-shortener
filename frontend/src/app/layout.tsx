import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "URL Shortener - Lightning Fast Link Shortening",
  description: "Create short, memorable links in seconds. Lightning-fast URL shortener with powerful analytics, custom aliases, and infinite scale.",
  keywords: ["url shortener", "link shortener", "short link", "custom links", "analytics"],
  authors: [{ name: "URL Shortener" }],
  openGraph: {
    title: "URL Shortener - Lightning Fast Link Shortening",
    description: "Create short, memorable links in seconds with powerful analytics.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "URL Shortener - Lightning Fast Link Shortening",
    description: "Create short, memorable links in seconds with powerful analytics.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.variable} font-sans antialiased`}>
        {children}
      </body>
    </html>
  );
}
