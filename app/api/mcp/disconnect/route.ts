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

  await getMcpConnectionManager().disconnect(serverId);
  return NextResponse.json({ ok: true });
}
