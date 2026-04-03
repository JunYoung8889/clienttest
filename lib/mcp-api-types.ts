/** API·클라이언트 공유: MCP 연결 상태(JSON 직렬화 가능) */

export type McpConnectionStatus = "idle" | "connecting" | "connected" | "error";

export type McpSessionSnapshot = {
  serverId: string;
  status: McpConnectionStatus;
  error?: string;
  serverName?: string;
  serverVersion?: string;
  tools: unknown[];
  prompts: unknown[];
  resources: unknown[];
};

export type McpStatusResponse = {
  sessions: Record<string, McpSessionSnapshot>;
};
