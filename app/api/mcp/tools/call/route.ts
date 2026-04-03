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
  const b = body as { serverId?: unknown; name?: unknown; arguments?: unknown };
  if (typeof b.serverId !== "string" || !b.serverId) {
    return NextResponse.json({ error: "serverId가 필요합니다." }, { status: 400 });
  }
  if (typeof b.name !== "string" || !b.name) {
    return NextResponse.json({ error: "name이 필요합니다." }, { status: 400 });
  }
  const args =
    b.arguments != null && typeof b.arguments === "object" && !Array.isArray(b.arguments)
      ? (b.arguments as Record<string, unknown>)
      : {};

  const client = getMcpConnectionManager().getClient(b.serverId);
  if (!client) {
    return NextResponse.json({ error: "연결된 세션이 없습니다." }, { status: 400 });
  }

  try {
    const result = await client.callTool({ name: b.name, arguments: args });
    return NextResponse.json({ result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "tool 호출 실패";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
