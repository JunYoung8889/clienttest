import { McpConnectionProvider } from "@/components/McpConnectionProvider";
import { SupabaseProvider } from "@/components/SupabaseProvider";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Gemini 채팅",
  description: "Gemini 스트리밍 채팅 · Supabase 저장",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SupabaseProvider>
          <McpConnectionProvider>{children}</McpConnectionProvider>
        </SupabaseProvider>
      </body>
    </html>
  );
}
