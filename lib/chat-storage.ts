/** 멀티 세션 채팅 상태 타입 및 순수 갱신 함수 (저장소는 Supabase — 레거시 localStorage는 마이그레이션용만) */

/** MCP 도구 호출 한 건(채팅 카드용) */
export type McpToolCallRecord = {
  id: string;
  serverId: string;
  serverName?: string;
  geminiName: string;
  mcpToolName: string;
  args: Record<string, unknown>;
  status: "pending" | "done" | "rejected" | "error";
  result?: unknown;
  error?: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** 어시스턴트 메시지에만: MCP 도구 제안·실행 결과 */
  mcpToolCalls?: McpToolCallRecord[];
};

export type ChatSession = {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
};

export type ChatStore = {
  version: 3;
  activeId: string;
  sessions: ChatSession[];
};

export const CHAT_LEGACY_STORAGE_V3_KEY = "clienttest-chats-v3";
const STORAGE_V3 = CHAT_LEGACY_STORAGE_V3_KEY;
const STORAGE_V2 = "clienttest-chats-v2";
const LEGACY_V1 = "clienttest-chat-v1";

/** Supabase 마이그레이션 여부 판별용 — v1/v2/v3 중 하나라도 있으면 true */
export function hasLegacyChatLocalStorageKeys(): boolean {
  if (typeof window === "undefined") return false;
  return (
    localStorage.getItem(STORAGE_V3) != null ||
    localStorage.getItem(STORAGE_V2) != null ||
    localStorage.getItem(LEGACY_V1) != null
  );
}

export function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function defaultTitleFromMessages(messages: ChatMessage[]): string {
  const first = messages.find((m) => m.role === "user");
  if (!first?.content.trim()) return "새 채팅";
  const line = first.content.trim().split(/\r?\n/)[0] ?? "";
  return line.length > 36 ? `${line.slice(0, 36)}…` : line;
}

function emptySession(): ChatSession {
  const id = createId();
  return {
    id,
    title: "새 채팅",
    updatedAt: Date.now(),
    messages: [],
  };
}

export function createInitialStore(): ChatStore {
  const s = emptySession();
  return { version: 3, activeId: s.id, sessions: [s] };
}

function parseLegacyMessages(raw: string): ChatMessage[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is ChatMessage =>
          m != null &&
          typeof m === "object" &&
          "id" in m &&
          "role" in m &&
          "content" in m &&
          typeof (m as ChatMessage).id === "string" &&
          ((m as ChatMessage).role === "user" || (m as ChatMessage).role === "assistant") &&
          typeof (m as ChatMessage).content === "string",
      )
      .map((m) => {
        const base = { ...m, content: String((m as ChatMessage).content) } as ChatMessage;
        return base;
      });
  } catch {
    return [];
  }
}

function migrateV2ToV3(parsed: { activeId: string; sessions: ChatSession[] }): ChatStore {
  return {
    version: 3,
    activeId: parsed.activeId,
    sessions: parsed.sessions.map((s) => ({
      ...s,
      messages: s.messages.map((m) => {
        const msg: ChatMessage = { ...m, content: m.content };
        return msg;
      }),
    })),
  };
}

/** 레거시 localStorage에서만 읽기 (Supabase 마이그레이션 시 1회 사용) — v3 → v2 → v1 */
export function loadChatStoreFromLocalStorage(): ChatStore {
  if (typeof window === "undefined") return createInitialStore();

  try {
    const v3 = localStorage.getItem(STORAGE_V3);
    if (v3) {
      const parsed = JSON.parse(v3) as ChatStore;
      if (
        parsed?.version === 3 &&
        typeof parsed.activeId === "string" &&
        Array.isArray(parsed.sessions) &&
        parsed.sessions.length > 0
      ) {
        return parsed;
      }
    }

    const v2 = localStorage.getItem(STORAGE_V2);
    if (v2) {
      const parsed = JSON.parse(v2) as { version?: number; activeId?: string; sessions?: ChatSession[] };
      if (
        parsed?.version === 2 &&
        typeof parsed.activeId === "string" &&
        Array.isArray(parsed.sessions) &&
        parsed.sessions.length > 0
      ) {
        const next = migrateV2ToV3({
          activeId: parsed.activeId,
          sessions: parsed.sessions,
        });
        localStorage.setItem(STORAGE_V3, JSON.stringify(next));
        return next;
      }
    }

    const legacy = localStorage.getItem(LEGACY_V1);
    if (legacy) {
      const messages = parseLegacyMessages(legacy);
      const s: ChatSession = {
        id: createId(),
        title: messages.length ? defaultTitleFromMessages(messages) : "새 채팅",
        updatedAt: Date.now(),
        messages,
      };
      const store: ChatStore = { version: 3, activeId: s.id, sessions: [s] };
      localStorage.removeItem(LEGACY_V1);
      localStorage.setItem(STORAGE_V3, JSON.stringify(store));
      return store;
    }
  } catch {
    // 무시 후 초기값
  }

  return createInitialStore();
}

/** 레거시 동기 저장(디버그·호환용). 일반 경로는 Supabase 사용 */
export function saveChatStoreToLocalStorage(store: ChatStore): void {
  try {
    localStorage.setItem(STORAGE_V3, JSON.stringify(store));
  } catch {
    // 용량 등
  }
}

/** Supabase 전환 후 localStorage 채팅 키 제거 */
export function clearChatLocalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(STORAGE_V3);
    localStorage.removeItem(STORAGE_V2);
    localStorage.removeItem(LEGACY_V1);
  } catch {
    /* 무시 */
  }
}

export function getActiveSession(store: ChatStore): ChatSession | undefined {
  return store.sessions.find((s) => s.id === store.activeId);
}

export function setActiveMessages(
  store: ChatStore,
  messages: ChatMessage[],
): ChatStore {
  const idx = store.sessions.findIndex((s) => s.id === store.activeId);
  if (idx === -1) return store;
  const next = [...store.sessions];
  next[idx] = {
    ...next[idx],
    messages,
    updatedAt: Date.now(),
  };
  return { ...store, sessions: next };
}

/** AI·수동으로 만든 제목을 특정 세션에 반영 */
export function setSessionTitle(
  store: ChatStore,
  sessionId: string,
  title: string,
): ChatStore {
  const trimmed = title.trim().slice(0, 48);
  if (!trimmed) return store;
  const idx = store.sessions.findIndex((s) => s.id === sessionId);
  if (idx === -1) return store;
  const next = [...store.sessions];
  next[idx] = { ...next[idx], title: trimmed, updatedAt: Date.now() };
  return { ...store, sessions: next };
}

export function addSession(store: ChatStore): ChatStore {
  const s = emptySession();
  return {
    ...store,
    activeId: s.id,
    sessions: [s, ...store.sessions],
  };
}

export function selectSession(store: ChatStore, sessionId: string): ChatStore {
  if (!store.sessions.some((s) => s.id === sessionId)) return store;
  return { ...store, activeId: sessionId };
}

export function deleteSession(store: ChatStore, sessionId: string): ChatStore {
  const rest = store.sessions.filter((s) => s.id !== sessionId);
  if (rest.length === 0) {
    const s = emptySession();
    return { ...store, activeId: s.id, sessions: [s] };
  }
  let activeId = store.activeId;
  if (sessionId === store.activeId) {
    activeId = rest[0]!.id;
  }
  return { ...store, activeId, sessions: rest };
}

/** 현재 세션 메시지만 비움 (세션은 유지) */
export function clearActiveSessionMessages(store: ChatStore): ChatStore {
  const idx = store.sessions.findIndex((s) => s.id === store.activeId);
  if (idx === -1) return store;
  const next = [...store.sessions];
  next[idx] = {
    ...next[idx],
    messages: [],
    updatedAt: Date.now(),
    title: "새 채팅",
  };
  return { ...store, sessions: next };
}

/** 최근 수정 순으로 목록 정렬 (표시용) */
export function sortedSessions(store: ChatStore): ChatSession[] {
  return [...store.sessions].sort((a, b) => b.updatedAt - a.updatedAt);
}
