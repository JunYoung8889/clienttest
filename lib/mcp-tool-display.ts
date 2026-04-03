/**
 * MCP callTool 결과를 채팅에 보기 좋게 표시하기 위한 문자열 변환
 * (서버에서 JSON.stringify 된 문자열이 올 수 있음)
 */

/** MCP CallToolResult.content[] 중 text 파트를 우선 추출 */
export function formatMcpToolResultForChat(result: unknown): string {
  if (result == null) return "";
  let parsed: unknown = result;
  if (typeof result === "string") {
    try {
      parsed = JSON.parse(result) as unknown;
    } catch {
      return result.trim() || "(빈 응답)";
    }
  }
  if (parsed === null || typeof parsed !== "object") {
    return String(parsed);
  }
  const o = parsed as Record<string, unknown>;
  const content = o.content;
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const item of content) {
      if (!item || typeof item !== "object") continue;
      const c = item as Record<string, unknown>;
      if (c.type === "text" && typeof c.text === "string" && c.text.length > 0) {
        parts.push(c.text);
      }
    }
    if (parts.length > 0) return parts.join("\n\n");
  }
  try {
    return JSON.stringify(parsed, null, 2);
  } catch {
    return String(parsed);
  }
}
