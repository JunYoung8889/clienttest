/** MCP 서버 목록 타입·파서 (저장소는 Supabase — 레거시 localStorage는 마이그레이션용만) */

import { createId } from "@/lib/chat-storage";

export type McpTransport = "streamable-http" | "stdio";

export type McpServerStreamableHttp = {
  id: string;
  name: string;
  transport: "streamable-http";
  url: string;
  headers: Record<string, string>;
};

export type McpServerStdio = {
  id: string;
  name: string;
  transport: "stdio";
  command: string;
  args: string[];
  env: Record<string, string>;
};

export type McpServer = McpServerStreamableHttp | McpServerStdio;

export type McpServerStore = {
  version: 1;
  servers: McpServer[];
};

export const MCP_SERVER_LEGACY_STORAGE_KEY = "clienttest-mcp-servers-v1";
const STORAGE_KEY = MCP_SERVER_LEGACY_STORAGE_KEY;

export function hasLegacyMcpServerLocalStorageKey(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(STORAGE_KEY) != null;
}

export function createInitialMcpServerStore(): McpServerStore {
  return { version: 1, servers: [] };
}

function emptyHeaders(): Record<string, string> {
  return {};
}

/** 기본값: Streamable HTTP, 빈 URL */
export function createDefaultServer(): McpServer {
  return {
    id: createId(),
    name: "새 서버",
    transport: "streamable-http",
    url: "",
    headers: emptyHeaders(),
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === "object" && !Array.isArray(v);
}

function parseHeaders(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(raw)) {
    const key = k.trim();
    if (!key) continue;
    if (typeof val === "string") out[key] = val;
  }
  return out;
}

function parseStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === "string").map((s) => s);
}

/** API·가져오기 등에서 동일 검증 재사용 */
export function parseMcpServer(raw: unknown): McpServer | null {
  if (!isRecord(raw)) return null;
  const id = raw.id;
  const name = raw.name;
  const transport = raw.transport;
  if (typeof id !== "string" || id.length === 0) return null;
  if (typeof name !== "string") return null;
  if (transport === "streamable-http") {
    const url = typeof raw.url === "string" ? raw.url : "";
    return {
      id,
      name: name || "서버",
      transport: "streamable-http",
      url,
      headers: parseHeaders(raw.headers),
    };
  }
  if (transport === "stdio") {
    const command = typeof raw.command === "string" ? raw.command : "";
    const args = parseStringArray(raw.args);
    const env = parseHeaders(raw.env);
    return {
      id,
      name: name || "서버",
      transport: "stdio",
      command,
      args,
      env,
    };
  }
  return null;
}

/** 레거시 localStorage에서만 읽기 (Supabase 마이그레이션 시 1회 사용) */
export function loadMcpServerStoreFromLocalStorage(): McpServerStore {
  if (typeof window === "undefined") return createInitialMcpServerStore();

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialMcpServerStore();
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.servers)) {
      return createInitialMcpServerStore();
    }
    const servers: McpServer[] = [];
    for (const item of parsed.servers) {
      const s = parseMcpServer(item);
      if (s) servers.push(s);
    }
    return { version: 1, servers };
  } catch {
    return createInitialMcpServerStore();
  }
}

/** 레거시 동기 저장(디버그·호환용). 일반 경로는 Supabase 사용 */
export function saveMcpServerStoreToLocalStorage(store: McpServerStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // 용량 등
  }
}

/** Supabase 전환 후 localStorage MCP 키 제거 */
export function clearMcpServerLocalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* 무시 */
  }
}

export function addServer(store: McpServerStore, server?: McpServer): McpServerStore {
  const next = server ?? createDefaultServer();
  return { ...store, servers: [...store.servers, next] };
}

export function updateServer(store: McpServerStore, server: McpServer): McpServerStore {
  const idx = store.servers.findIndex((s) => s.id === server.id);
  if (idx === -1) return store;
  const next = [...store.servers];
  next[idx] = server;
  return { ...store, servers: next };
}

export function deleteServer(store: McpServerStore, id: string): McpServerStore {
  return {
    ...store,
    servers: store.servers.filter((s) => s.id !== id),
  };
}

/** 빈 키 제거 후 헤더/환경변수 객체 정리 */
export function sanitizeKeyValueRecord(input: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    const key = k.trim();
    if (!key) continue;
    out[key] = v;
  }
  return out;
}

/** Streamable HTTP 설정으로 전환 시 기본 필드 보존 */
export function toStreamableHttp(
  base: Pick<McpServer, "id" | "name">,
  url: string,
  headers: Record<string, string>,
): McpServerStreamableHttp {
  return {
    id: base.id,
    name: base.name,
    transport: "streamable-http",
    url,
    headers: sanitizeKeyValueRecord(headers),
  };
}

/** stdio 설정으로 전환 */
export function toStdio(
  base: Pick<McpServer, "id" | "name">,
  command: string,
  args: string[],
  env: Record<string, string>,
): McpServerStdio {
  return {
    id: base.id,
    name: base.name,
    transport: "stdio",
    command,
    args,
    env: sanitizeKeyValueRecord(env),
  };
}

/** 내보내기용 JSON 문자열 */
export function exportMcpServerStoreJson(store: McpServerStore): string {
  return JSON.stringify(store, null, 2);
}

/** 가져오기: 전체 스토어 검증 */
export function importMcpServerStoreJson(
  raw: string,
): { ok: true; store: McpServerStore } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, error: "JSON 파싱에 실패했습니다." };
  }
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.servers)) {
    return { ok: false, error: "지원하지 않는 형식입니다 (version 1 필요)." };
  }
  const servers: McpServer[] = [];
  for (const item of parsed.servers) {
    const s = parseMcpServer(item);
    if (!s) return { ok: false, error: "서버 항목 형식이 올바르지 않습니다." };
    servers.push(s);
  }
  return { ok: true, store: { version: 1, servers } };
}
