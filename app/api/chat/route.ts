import { GoogleGenAI, type Content } from "@google/genai";
import type { McpApprovalCallPayload } from "@/lib/chat-mcp-types";
import {
  mcpExecuteAndStreamFinal,
  mcpProposeTurn,
  type ChatTextMessage,
  type McpApprovalCall,
} from "@/lib/chat-mcp-server";
import { handleGeminiError } from "@/lib/gemini-error-parse";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const MODEL_ID = "gemini-2.5-flash-lite";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

function toContents(messages: ChatMessage[]): Content[] {
  return messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
}

function isMcpApprovalCall(x: unknown): x is McpApprovalCallPayload {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.geminiName === "string" &&
    typeof o.serverId === "string" &&
    typeof o.mcpToolName === "string"
  );
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY가 설정되어 있지 않습니다. .env.local을 확인하세요." },
      { status: 500 },
    );
  }

  let body: {
    messages?: ChatMessage[];
    mcpServerIds?: unknown;
    mcpApprovedCalls?: unknown;
    /** 승인 실행 시 체인용: 연결된 MCP 서버 ID 전체 */
    mcpExecuteServerIds?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 본문입니다." }, { status: 400 });
  }

  const messages = body.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json({ error: "messages 배열이 필요합니다." }, { status: 400 });
  }

  for (const m of messages) {
    if (
      (m.role !== "user" && m.role !== "assistant") ||
      typeof m.content !== "string"
    ) {
      return NextResponse.json({ error: "메시지 형식이 올바르지 않습니다." }, { status: 400 });
    }
  }

  const last = messages[messages.length - 1];
  if (last.role !== "user" || typeof last.content !== "string") {
    return NextResponse.json(
      { error: "마지막 메시지는 user 역할의 문자열 content여야 합니다." },
      { status: 400 },
    );
  }

  const textMessages: ChatTextMessage[] = messages.map(({ role, content }) => ({ role, content }));

  /** MCP 도구 실행 후 최종 답변 스트림 */
  const approvedRaw = body.mcpApprovedCalls;
  if (Array.isArray(approvedRaw) && approvedRaw.length > 0) {
    const approved: McpApprovalCall[] = [];
    for (const x of approvedRaw) {
      if (!isMcpApprovalCall(x)) {
        return NextResponse.json({ error: "mcpApprovedCalls 항목 형식이 올바르지 않습니다." }, { status: 400 });
      }
      approved.push({
        id: typeof x.id === "string" ? x.id : undefined,
        geminiName: x.geminiName,
        args: x.args as Record<string, unknown> | undefined,
        serverId: x.serverId,
        mcpToolName: x.mcpToolName,
        serverName: typeof x.serverName === "string" ? x.serverName : undefined,
      });
    }
    const execIdsRaw = body.mcpExecuteServerIds;
    const mcpExecuteServerIds =
      Array.isArray(execIdsRaw) && execIdsRaw.length > 0
        ? execIdsRaw.filter((x): x is string => typeof x === "string" && x.length > 0)
        : undefined;
    try {
      const stream = await mcpExecuteAndStreamFinal({
        apiKey,
        messages: textMessages,
        approved,
        mcpServerIds: mcpExecuteServerIds,
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      return handleGeminiError(err);
    }
  }

  const mcpIds = body.mcpServerIds;
  if (Array.isArray(mcpIds) && mcpIds.length > 0) {
    const ids = mcpIds.filter((x): x is string => typeof x === "string" && x.length > 0);
    if (ids.length === 0) {
      return NextResponse.json({ error: "mcpServerIds가 비어 있습니다." }, { status: 400 });
    }
    try {
      const result = await mcpProposeTurn({
        apiKey,
        messages: textMessages,
        mcpServerIds: ids,
      });
      if (result.kind === "approval") {
        return NextResponse.json({
          mode: "mcp_approval",
          calls: result.calls,
        });
      }
      return NextResponse.json({
        mode: "mcp_text",
        text: result.text,
      });
    } catch (err) {
      return handleGeminiError(err);
    }
  }

  const contents = toContents(messages);

  const ai = new GoogleGenAI({ apiKey });

  let streamIterator: AsyncIterable<{ text?: string }>;
  try {
    streamIterator = await ai.models.generateContentStream({
      model: MODEL_ID,
      contents,
    });
  } catch (err) {
    return handleGeminiError(err);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of streamIterator) {
          const text = chunk.text ?? "";
          if (text) {
            controller.enqueue(encoder.encode(`${JSON.stringify({ d: text })}\n`));
          }
        }

        controller.close();
      } catch (err) {
        controller.error(
          err instanceof Error ? err : new Error("스트리밍 중 오류가 발생했습니다."),
        );
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
