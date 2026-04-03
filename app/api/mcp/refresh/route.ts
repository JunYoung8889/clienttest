import { getMcpConnectionManager } from "@/lib/mcp-connection-manager";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON 본문이 필요합니다." }, { status: 400 });
  }
  const serverId = (body as { serverId?: unknown }).serverId;
  if (typeof serverId !== "string" || !serverId) {
    return NextResponse.json({ error: "serverId가 필요합니다." }, { status: 400 });
  }

  try {
    await getMcpConnectionManager().refreshLists(serverId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "갱신 실패";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
