import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "MCP 서버",
  description: "MCP 서버 목록 및 전송 방식 설정 (로컬 저장)",
};

export default function McpLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
