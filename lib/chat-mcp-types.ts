/** 채팅 ↔ MCP API 공유 타입 (클라이언트·서버) */

export type McpApprovalCallPayload = {
  id?: string;
  geminiName: string;
  args?: Record<string, unknown>;
  serverId: string;
  mcpToolName: string;
  serverName?: string;
};
