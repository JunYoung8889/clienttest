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
  const b = body as { serverId?: unknown; uri?: unknown };
  if (typeof b.serverId !== "string" || !b.serverId) {
    return NextResponse.json({ error: "serverId가 필요합니다." }, { status: 400 });
  }
  if (typeof b.uri !== "string" || !b.uri) {
    return NextResponse.json({ error: "uri가 필요합니다." }, { status: 400 });
  }

  const client = getMcpConnectionManager().getClient(b.serverId);
  if (!client) {
    return NextResponse.json({ error: "연결된 세션이 없습니다." }, { status: 400 });
  }

  try {
    const result = await client.readResource({ uri: b.uri });
    return NextResponse.json({ result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "resource 읽기 실패";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
