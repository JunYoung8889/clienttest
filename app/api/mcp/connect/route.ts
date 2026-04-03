import { getMcpConnectionManager } from "@/lib/mcp-connection-manager";
import { parseMcpServer } from "@/lib/mcp-server-storage";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON 본문이 필요합니다." }, { status: 400 });
  }
  const rec = body as { server?: unknown };
  const server = parseMcpServer(rec?.server);
  if (!server) {
    return NextResponse.json({ error: "유효한 server 객체가 필요합니다." }, { status: 400 });
  }

  try {
    await getMcpConnectionManager().connect(server);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "연결 실패";
    return NextResponse.json({ ok: false, error: msg }, { status: 502 });
  }
}
