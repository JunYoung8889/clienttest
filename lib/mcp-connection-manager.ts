/**
 * Node 전용: `@modelcontextprotocol/sdk`로 MCP 클라이언트(전송당 1개 인스턴스)를 보관하는 싱글톤 관리자.
 * Next Route Handler에서만 import합니다.
 */
import "server-only";

import type { McpSessionSnapshot, McpStatusResponse } from "@/lib/mcp-api-types";
import type { McpServer } from "@/lib/mcp-server-storage";
import { Client } from "@modelcontextprotocol/sdk/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { MCP_CONNECT_TIMEOUT_MS, withTimeout } from "@/lib/mcp-timeouts";

type SessionStatus = "connecting" | "connected" | "error";

type SessionEntry = {
  /** 연결 실패 시 없을 수 있음 */
  client?: Client;
  status: SessionStatus;
  error?: string;
  tools: unknown[];
  prompts: unknown[];
  resources: unknown[];
  serverName?: string;
  serverVersion?: string;
};

const GLOBAL_KEY = "__clienttestMcpConnectionManager";

function getSessionMap(): Map<string, SessionEntry> {
  const g = globalThis as unknown as { [GLOBAL_KEY]?: Map<string, SessionEntry> };
  if (!g[GLOBAL_KEY]) g[GLOBAL_KEY] = new Map();
  return g[GLOBAL_KEY]!;
}

async function paginateTools(client: Client): Promise<unknown[]> {
  const out: unknown[] = [];
  let cursor: string | undefined;
  for (;;) {
    const r = await client.listTools(cursor ? { cursor } : undefined);
    out.push(...r.tools);
    if (!r.nextCursor) break;
    cursor = r.nextCursor;
  }
  return out;
}

async function paginatePrompts(client: Client): Promise<unknown[]> {
  const out: unknown[] = [];
  let cursor: string | undefined;
  for (;;) {
    const r = await client.listPrompts(cursor ? { cursor } : undefined);
    out.push(...r.prompts);
    if (!r.nextCursor) break;
    cursor = r.nextCursor;
  }
  return out;
}

async function paginateResources(client: Client): Promise<unknown[]> {
  const out: unknown[] = [];
  let cursor: string | undefined;
  for (;;) {
    const r = await client.listResources(cursor ? { cursor } : undefined);
    out.push(...r.resources);
    if (!r.nextCursor) break;
    cursor = r.nextCursor;
  }
  return out;
}

function createTransport(server: McpServer): Transport {
  if (server.transport === "stdio") {
    const baseEnv = getDefaultEnvironment();
    const env = { ...baseEnv, ...server.env };
    return new StdioClientTransport({
      command: server.command,
      args: server.args.length ? server.args : undefined,
      env,
      stderr: "inherit",
    });
  }

  const url = new URL(server.url);
  const headers = new Headers();
  for (const [k, v] of Object.entries(server.headers)) {
    if (k.trim()) headers.set(k, v);
  }
  return new StreamableHTTPClientTransport(url, {
    requestInit: { headers },
  });
}

function entryToSnapshot(serverId: string, s: SessionEntry): McpSessionSnapshot {
  let status: McpSessionSnapshot["status"];
  if (s.status === "connecting") status = "connecting";
  else if (s.status === "connected") status = "connected";
  else status = "error";

  return {
    serverId,
    status,
    error: s.error,
    serverName: s.serverName,
    serverVersion: s.serverVersion,
    tools: s.tools,
    prompts: s.prompts,
    resources: s.resources,
  };
}

/** 서버별 연결을 보관하는 싱글톤(각 성공 연결마다 별도 Client 인스턴스) */
export class McpConnectionManager {
  private readonly sessions = getSessionMap();

  getSnapshot(): McpStatusResponse {
    const sessions: Record<string, McpSessionSnapshot> = {};
    for (const [id, s] of this.sessions) {
      sessions[id] = entryToSnapshot(id, s);
    }
    return { sessions };
  }

  getClient(serverId: string): Client | null {
    const s = this.sessions.get(serverId);
    if (!s || s.status !== "connected" || !s.client) return null;
    return s.client;
  }

  async connect(server: McpServer): Promise<void> {
    const existing = this.sessions.get(server.id);
    if (existing?.status === "connecting") {
      throw new Error("이미 연결 중입니다.");
    }
    if (existing?.client) {
      await this.disconnect(server.id);
    }

    const client = new Client({ name: "clienttest-mcp", version: "0.1.0" });
    const entry: SessionEntry = {
      client,
      status: "connecting",
      tools: [],
      prompts: [],
      resources: [],
    };
    this.sessions.set(server.id, entry);

    try {
      const transport = createTransport(server);
      await withTimeout(client.connect(transport), MCP_CONNECT_TIMEOUT_MS, "MCP 서버 연결");

      const ver = client.getServerVersion();
      if (ver) {
        entry.serverName = ver.name;
        entry.serverVersion = ver.version;
      }

      try {
        entry.tools = await paginateTools(client);
      } catch {
        entry.tools = [];
      }
      try {
        entry.prompts = await paginatePrompts(client);
      } catch {
        entry.prompts = [];
      }
      try {
        entry.resources = await paginateResources(client);
      } catch {
        entry.resources = [];
      }

      entry.status = "connected";
      entry.error = undefined;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      entry.status = "error";
      entry.error = msg;
      try {
        await client.close();
      } catch {
        /* 무시 */
      }
      entry.client = undefined;
      throw e;
    }
  }

  async disconnect(serverId: string): Promise<void> {
    const s = this.sessions.get(serverId);
    if (!s) return;
    if (s.client) {
      try {
        await s.client.close();
      } catch {
        /* 무시 */
      }
    }
    this.sessions.delete(serverId);
  }

  async refreshLists(serverId: string): Promise<void> {
    const s = this.sessions.get(serverId);
    if (!s?.client || s.status !== "connected") {
      throw new Error("연결된 세션이 없습니다.");
    }
    const c = s.client;
    try {
      s.tools = await paginateTools(c);
    } catch {
      s.tools = [];
    }
    try {
      s.prompts = await paginatePrompts(c);
    } catch {
      s.prompts = [];
    }
    try {
      s.resources = await paginateResources(c);
    } catch {
      s.resources = [];
    }
  }
}

let managerSingleton: McpConnectionManager | null = null;

export function getMcpConnectionManager(): McpConnectionManager {
  if (!managerSingleton) managerSingleton = new McpConnectionManager();
  return managerSingleton;
}
