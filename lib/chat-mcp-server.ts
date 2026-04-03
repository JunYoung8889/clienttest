/**
 * Gemini ↔ MCP 연동 (서버 전용)
 */
import "server-only";

import {
  createModelContent,
  createPartFromFunctionCall,
  createPartFromFunctionResponse,
  createUserContent,
  FunctionCallingConfigMode,
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
} from "@google/genai";
import { getMcpConnectionManager } from "@/lib/mcp-connection-manager";
import { MCP_CALL_TOOL_TIMEOUT_MS, withTimeout } from "@/lib/mcp-timeouts";
import {
  findMapping,
  mcpToolsToGeminiDeclarations,
  type McpGeminiToolMapping,
} from "@/lib/mcp-gemini-bridge";
import type { McpApprovalCallPayload } from "@/lib/chat-mcp-types";

const MODEL_ID = "gemini-2.5-flash-lite";

/** 제안 단계: 도구를 쓰도록 유도 (사용자에게 좌표·확인만 요청하는 응답 방지) */
const MCP_PROPOSE_SYSTEM_INSTRUCTION = [
  "연결된 MCP 도구를 사용할 수 있습니다.",
  "날씨·지도·검색·지오코딩 등 도구로 답할 수 있는 질문에는 반드시 적절한 MCP 도구를 호출하세요.",
  "장소나 역 이름이 있으면 지오코딩·검색 등 제공된 도구로 좌표나 위치를 스스로 조회하세요.",
  "사용자에게 위도·경도를 묻거나, “조회해 드릴까요?”처럼 확인만 요청하지 마세요.",
  "도구로 처리 가능한데 자연어로만 넘기지 마세요.",
].join("\n");

/** 실행 단계 체인: 승인 후에도 도구를 이어 호출하고 확인 질문으로 멈추지 않도록 */
const MCP_EXECUTE_TOOL_SYSTEM_INSTRUCTION = [
  "사용자는 이미 MCP 도구 실행을 승인했습니다.",
  "이전 도구 결과가 있으면 다음에 필요한 도구를 이어서 호출해 질문을 완결하세요.",
  "사용자에게 좌표를 다시 묻거나 불필요한 확인 질문을 하지 마세요.",
].join("\n");

/** 최종 스트림(도구 없음): 대화·도구 결과만으로 답변 */
const MCP_EXECUTE_FINAL_SYSTEM_INSTRUCTION =
  "위 대화와 도구 실행 결과만을 바탕으로 사용자 질문에 답하세요. 확인 질문으로 끝내지 말고, 사용자 언어로 간결히 정리하세요.";

export type ChatTextMessage = { role: "user" | "assistant"; content: string };

export type McpApprovalCall = McpApprovalCallPayload;

function toGeminiContents(messages: ChatTextMessage[]): Content[] {
  return messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
}

function callToolResultToRecord(result: unknown): Record<string, unknown> {
  try {
    return { output: JSON.stringify(result) };
  } catch {
    return { output: String(result) };
  }
}

const MCP_EXECUTE_MAX_CHAIN = 8;

/** 연결된 MCP 서버 ID 목록으로 Gemini 함수 선언·매핑 구성 */
function buildDeclarationsFromServerIds(
  mgr: ReturnType<typeof getMcpConnectionManager>,
  serverIds: string[],
): { declarations: FunctionDeclaration[]; mappings: McpGeminiToolMapping[] } {
  const declarations: FunctionDeclaration[] = [];
  const mappings: McpGeminiToolMapping[] = [];
  const seen = new Set<string>();
  for (const sid of serverIds) {
    if (!sid || seen.has(sid)) continue;
    seen.add(sid);
    const client = mgr.getClient(sid);
    if (!client) continue;
    const snap = mgr.getSnapshot().sessions[sid];
    const tools = snap?.tools ?? [];
    const { declarations: ds, mappings: ms } = mcpToolsToGeminiDeclarations(sid, tools);
    declarations.push(...ds);
    mappings.push(...ms);
  }
  return { declarations, mappings };
}

/** 마지막 user 메시지 텍스트 */
function getLastUserContent(messages: ChatTextMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === "user") return messages[i]!.content;
  }
  return "";
}

/**
 * 날씨·장소 등 도구가 필요해 보이는데 모델이 텍스트만 낸 경우, ANY 재시도 여부
 */
function shouldRetryProposeWithForcedTool(lastUser: string): boolean {
  const t = lastUser.toLowerCase();
  return (
    /날씨|기온|온도|미세먼지|강수|weather|forecast|temperature|rain|snow/i.test(t) ||
    /\b역\b|지역|주소|위치|좌표|위도|경도|geocode|location|지도|map/i.test(t)
  );
}

type McpToolResultRow = {
  serverId: string;
  mcpToolName: string;
  ok: boolean;
  output?: string;
  error?: string;
};

/** MCP callTool 실행 후 functionResponse 파트·NDJSON용 행 생성 */
async function executeMcpToolCall(
  mgr: ReturnType<typeof getMcpConnectionManager>,
  c: {
    id?: string;
    geminiName: string;
    serverId: string;
    mcpToolName: string;
    args?: Record<string, unknown>;
  },
  callIndex: number,
): Promise<{ part: ReturnType<typeof createPartFromFunctionResponse>; row: McpToolResultRow }> {
  const respId = c.id ?? `call_${callIndex}`;
  const client = mgr.getClient(c.serverId);
  if (!client) {
    return {
      part: createPartFromFunctionResponse(respId, c.geminiName, {
        error: "MCP 세션이 연결되어 있지 않습니다.",
      }),
      row: {
        serverId: c.serverId,
        mcpToolName: c.mcpToolName,
        ok: false,
        error: "MCP 세션이 연결되어 있지 않습니다.",
      },
    };
  }
  try {
    const result = await withTimeout(
      client.callTool({
        name: c.mcpToolName,
        arguments: (c.args ?? {}) as Record<string, unknown>,
      }),
      MCP_CALL_TOOL_TIMEOUT_MS,
      "MCP 도구 호출",
    );
    return {
      part: createPartFromFunctionResponse(
        respId,
        c.geminiName,
        callToolResultToRecord(result),
      ),
      row: {
        serverId: c.serverId,
        mcpToolName: c.mcpToolName,
        ok: true,
        output: JSON.stringify(result),
      },
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      part: createPartFromFunctionResponse(respId, c.geminiName, { error: msg }),
      row: {
        serverId: c.serverId,
        mcpToolName: c.mcpToolName,
        ok: false,
        error: msg,
      },
    };
  }
}

/** 1차: 도구 선언과 함께 생성 → 함수 호출이면 승인용 페이로드, 아니면 텍스트만 */
export async function mcpProposeTurn(params: {
  apiKey: string;
  messages: ChatTextMessage[];
  mcpServerIds: string[];
}): Promise<{ kind: "text"; text: string } | { kind: "approval"; calls: McpApprovalCall[] }> {
  const mgr = getMcpConnectionManager();
  const declarations: FunctionDeclaration[] = [];
  const mappings: McpGeminiToolMapping[] = [];

  for (const sid of params.mcpServerIds) {
    const client = mgr.getClient(sid);
    if (!client) continue;
    const snap = mgr.getSnapshot().sessions[sid];
    const tools = snap?.tools ?? [];
    const { declarations: ds, mappings: ms } = mcpToolsToGeminiDeclarations(sid, tools);
    declarations.push(...ds);
    mappings.push(...ms);
  }

  if (declarations.length === 0) {
    throw new Error("선택한 MCP 서버에 연결된 세션이 없거나 도구가 없습니다. MCP 페이지에서 연결하세요.");
  }

  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const contents = toGeminiContents(params.messages);
  const lastUser = getLastUserContent(params.messages);

  let response = await ai.models.generateContent({
    model: MODEL_ID,
    contents,
    config: {
      systemInstruction: MCP_PROPOSE_SYSTEM_INSTRUCTION,
      tools: [{ functionDeclarations: declarations }],
      toolConfig: {
        functionCallingConfig: {
          mode: FunctionCallingConfigMode.AUTO,
        },
      },
    },
  });

  if (!response.functionCalls?.length && shouldRetryProposeWithForcedTool(lastUser)) {
    response = await ai.models.generateContent({
      model: MODEL_ID,
      contents,
      config: {
        systemInstruction: MCP_PROPOSE_SYSTEM_INSTRUCTION,
        tools: [{ functionDeclarations: declarations }],
        toolConfig: {
          functionCallingConfig: {
            mode: FunctionCallingConfigMode.ANY,
          },
        },
      },
    });
  }

  const functionCalls = response.functionCalls;
  if (functionCalls?.length) {
    const calls: McpApprovalCall[] = [];
    for (const fc of functionCalls) {
      const map = findMapping(mappings, fc.name);
      if (!map) continue;
      const snap = mgr.getSnapshot().sessions[map.serverId];
      calls.push({
        id: fc.id,
        geminiName: fc.name ?? map.geminiName,
        args: (fc.args ?? {}) as Record<string, unknown>,
        serverId: map.serverId,
        mcpToolName: map.mcpToolName,
        serverName: snap?.serverName,
      });
    }
    if (calls.length === 0) {
      throw new Error("모델이 알 수 없는 함수를 호출했습니다.");
    }
    return { kind: "approval", calls };
  }

  const text = response.text ?? "";
  return { kind: "text", text };
}

/** 2차: 승인된 도구 실행 후 (필요 시 추가 도구 체인) 최종 답변 스트림 */
export async function mcpExecuteAndStreamFinal(params: {
  apiKey: string;
  messages: ChatTextMessage[];
  approved: McpApprovalCall[];
  /** 비어 있으면 approved에 등장한 serverId만 사용 (체인 시 전체 연결 서버 권장) */
  mcpServerIds?: string[];
}): Promise<ReadableStream<Uint8Array>> {
  const mgr = getMcpConnectionManager();
  const contents: Content[] = toGeminiContents(params.messages);

  const fcParts = params.approved.map((c) =>
    createPartFromFunctionCall(c.geminiName, c.args ?? {}),
  );
  contents.push(createModelContent(fcParts));

  const mcpClientResults: McpToolResultRow[] = [];
  const responsePartsFirst: ReturnType<typeof createPartFromFunctionResponse>[] = [];

  for (let i = 0; i < params.approved.length; i++) {
    const c = params.approved[i]!;
    const { part, row } = await executeMcpToolCall(mgr, c, mcpClientResults.length);
    responsePartsFirst.push(part);
    mcpClientResults.push(row);
  }

  contents.push(createUserContent(responsePartsFirst));

  const fromApproved = [...new Set(params.approved.map((c) => c.serverId))];
  const serverIdsForTools =
    params.mcpServerIds && params.mcpServerIds.length > 0 ? params.mcpServerIds : fromApproved;

  const { declarations, mappings } = buildDeclarationsFromServerIds(mgr, serverIdsForTools);
  if (declarations.length === 0) {
    throw new Error("MCP 도구 선언을 만들 수 없습니다. 연결 상태를 확인하세요.");
  }

  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  let chainStep = 0;
  let finalTextFromModel: string | null = null;

  while (chainStep < MCP_EXECUTE_MAX_CHAIN) {
    const response = await ai.models.generateContent({
      model: MODEL_ID,
      contents,
      config: {
        systemInstruction: MCP_EXECUTE_TOOL_SYSTEM_INSTRUCTION,
        tools: [{ functionDeclarations: declarations }],
        toolConfig: {
          functionCallingConfig: {
            mode: FunctionCallingConfigMode.AUTO,
          },
        },
      },
    });

    const functionCalls = response.functionCalls;
    if (functionCalls?.length) {
      const fcModelParts = functionCalls.map((fc) =>
        createPartFromFunctionCall(fc.name ?? "unknown", (fc.args ?? {}) as Record<string, unknown>),
      );
      contents.push(createModelContent(fcModelParts));

      const responsePartsChain: ReturnType<typeof createPartFromFunctionResponse>[] = [];
      for (let i = 0; i < functionCalls.length; i++) {
        const fc = functionCalls[i]!;
        const name = fc.name ?? "";
        const map = findMapping(mappings, name);
        if (!map) {
          const rid = fc.id ?? `chain_${chainStep}_${i}`;
          responsePartsChain.push(
            createPartFromFunctionResponse(rid, name || "unknown", {
              error: "알 수 없는 함수입니다.",
            }),
          );
          mcpClientResults.push({
            serverId: "",
            mcpToolName: name || "unknown",
            ok: false,
            error: "알 수 없는 함수입니다.",
          });
          continue;
        }
        const snap = mgr.getSnapshot().sessions[map.serverId];
        const c: McpApprovalCall = {
          id: fc.id,
          geminiName: fc.name ?? map.geminiName,
          args: (fc.args ?? {}) as Record<string, unknown>,
          serverId: map.serverId,
          mcpToolName: map.mcpToolName,
          serverName: snap?.serverName,
        };
        const { part, row } = await executeMcpToolCall(mgr, c, mcpClientResults.length);
        responsePartsChain.push(part);
        mcpClientResults.push(row);
      }
      contents.push(createUserContent(responsePartsChain));
      chainStep++;
      continue;
    }

    finalTextFromModel = response.text ?? "";
    break;
  }

  const encoder = new TextEncoder();

  async function* streamFinalAnswer(): AsyncGenerator<string> {
    if (finalTextFromModel && finalTextFromModel.length > 0) {
      const chunkSize = 48;
      for (let i = 0; i < finalTextFromModel.length; i += chunkSize) {
        yield finalTextFromModel.slice(i, i + chunkSize);
      }
      return;
    }
    const streamIterator = await ai.models.generateContentStream({
      model: MODEL_ID,
      contents,
      config: {
        systemInstruction: MCP_EXECUTE_FINAL_SYSTEM_INSTRUCTION,
      },
    });
    for await (const chunk of streamIterator) {
      const text = chunk.text ?? "";
      if (text) yield text;
    }
  }

  return new ReadableStream({
    async start(controller) {
      try {
        controller.enqueue(
          encoder.encode(`${JSON.stringify({ t: "mcp", results: mcpClientResults })}\n`),
        );
        for await (const piece of streamFinalAnswer()) {
          controller.enqueue(encoder.encode(`${JSON.stringify({ d: piece })}\n`));
        }
        controller.close();
      } catch (err) {
        controller.error(err instanceof Error ? err : new Error("스트리밍 오류"));
      }
    },
  });
}
