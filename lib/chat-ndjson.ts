/** MCP 실행 단계 스트림: 첫 줄에 {"t":"mcp","results":[...]} 가능 */
export type McpStreamResultRow = {
  serverId: string;
  mcpToolName: string;
  ok: boolean;
  output?: string;
  error?: string;
};

/**
 * /api/chat NDJSON 스트림 소비: 줄마다 {"d":"텍스트 델타"} 또는 {"t":"mcp",...}
 */
export async function consumeChatMcpNdjsonStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onDelta: (text: string) => void,
  onMcp?: (results: McpStreamResultRow[]) => void,
): Promise<void> {
  const decoder = new TextDecoder();
  let buffer = "";

  const flushLine = (line: string) => {
    const t = line.trim();
    if (!t) return;
    try {
      const obj = JSON.parse(t) as Record<string, unknown>;
      if (obj.t === "mcp" && Array.isArray(obj.results) && onMcp) {
        onMcp(obj.results as McpStreamResultRow[]);
        return;
      }
      if (Object.prototype.hasOwnProperty.call(obj, "d") && obj.d !== undefined) {
        onDelta(String(obj.d));
      }
    } catch {
      // 불완전/손상 줄 무시
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    for (;;) {
      const nl = buffer.indexOf("\n");
      if (nl === -1) break;
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      flushLine(line);
    }
    if (done) break;
  }
  buffer += decoder.decode();
  if (buffer.trim()) flushLine(buffer);
}

/**
 * /api/chat NDJSON 스트림 소비: 줄마다 {"d":"텍스트 델타"}
 */
export async function consumeChatNdjsonStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onDelta: (text: string) => void,
): Promise<void> {
  const decoder = new TextDecoder();
  let buffer = "";

  const flushLine = (line: string) => {
    const t = line.trim();
    if (!t) return;
    try {
      const obj = JSON.parse(t) as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(obj, "d") && obj.d !== undefined) {
        onDelta(String(obj.d));
      }
    } catch {
      // 불완전/손상 줄 무시
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    for (;;) {
      const nl = buffer.indexOf("\n");
      if (nl === -1) break;
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      flushLine(line);
    }
    if (done) break;
  }
  buffer += decoder.decode();
  if (buffer.trim()) flushLine(buffer);
}
