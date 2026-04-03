import type { FunctionDeclaration } from "@google/genai";

/** Gemini 함수 이름 (64자 이하, [a-zA-Z0-9_.:-]) */
export type McpGeminiToolMapping = {
  geminiName: string;
  serverId: string;
  mcpToolName: string;
};

function sanitizeGeminiFunctionNamePart(s: string): string {
  return s.replace(/[^a-zA-Z0-9_.:-]/g, "_").slice(0, 48);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === "object" && !Array.isArray(v);
}

/** MCP tools/list 항목에서 Gemini FunctionDeclaration + 매핑 생성 */
export function mcpToolsToGeminiDeclarations(
  serverId: string,
  tools: unknown[],
): { declarations: FunctionDeclaration[]; mappings: McpGeminiToolMapping[] } {
  const declarations: FunctionDeclaration[] = [];
  const mappings: McpGeminiToolMapping[] = [];
  const sid = sanitizeGeminiFunctionNamePart(serverId);

  let i = 0;
  for (const raw of tools) {
    if (!isRecord(raw)) continue;
    const name = raw.name;
    if (typeof name !== "string" || !name.length) continue;
    const description =
      typeof raw.description === "string" ? raw.description : `MCP tool ${name} (server ${serverId})`;

    const geminiName = `mcp_${sid}_${sanitizeGeminiFunctionNamePart(name)}_${i}`.slice(0, 64);
    i += 1;

    const inputSchema = raw.inputSchema;
    const decl: FunctionDeclaration = {
      name: geminiName,
      description,
    };
    if (inputSchema != null && typeof inputSchema === "object") {
      decl.parametersJsonSchema = inputSchema;
    }

    declarations.push(decl);
    mappings.push({ geminiName, serverId, mcpToolName: name });
  }

  return { declarations, mappings };
}

export function findMapping(
  mappings: McpGeminiToolMapping[],
  geminiName: string | undefined,
): McpGeminiToolMapping | undefined {
  if (!geminiName) return undefined;
  return mappings.find((m) => m.geminiName === geminiName);
}
