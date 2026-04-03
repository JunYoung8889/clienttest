import {
  createInitialStore,
  hasLegacyChatLocalStorageKeys,
  loadChatStoreFromLocalStorage,
  clearChatLocalStorage,
  type ChatMessage,
  type ChatSession,
  type ChatStore,
  type McpToolCallRecord,
} from "@/lib/chat-storage";
import type { Database, Json } from "@/lib/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

function rowToMessage(
  row: Database["public"]["Tables"]["chat_messages"]["Row"],
): ChatMessage {
  const raw = row.mcp_tool_calls;
  let mcpToolCalls: McpToolCallRecord[] | undefined;
  if (raw != null && Array.isArray(raw)) {
    mcpToolCalls = raw as unknown as McpToolCallRecord[];
  }
  const role = row.role === "user" || row.role === "assistant" ? row.role : "assistant";
  return {
    id: row.id,
    role,
    content: row.content,
    mcpToolCalls,
  };
}

/** DB → ChatStore (세션·메시지·활성 id) */
export async function fetchChatStore(
  supabase: SupabaseClient<Database>,
): Promise<ChatStore> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인(익명 포함)이 필요합니다.");
  }

  const { data: prefs } = await supabase
    .from("user_chat_preferences")
    .select("active_session_id")
    .eq("user_id", user.id)
    .maybeSingle();

  const { data: sessions, error: sessErr } = await supabase
    .from("chat_sessions")
    .select("*")
    .eq("user_id", user.id)
    .order("updated_at_ms", { ascending: false });

  if (sessErr) throw sessErr;
  if (!sessions?.length) {
    return createInitialStore();
  }

  const sessionIds = sessions.map((s) => s.id);
  const { data: messageRows, error: msgErr } = await supabase
    .from("chat_messages")
    .select("*")
    .in("session_id", sessionIds)
    .order("sort_index", { ascending: true });

  if (msgErr) throw msgErr;

  const bySession = new Map<string, ChatMessage[]>();
  for (const sid of sessionIds) bySession.set(sid, []);
  for (const m of messageRows ?? []) {
    const list = bySession.get(m.session_id) ?? [];
    list.push(rowToMessage(m));
    bySession.set(m.session_id, list);
  }

  const chatSessions: ChatSession[] = sessions.map((s) => ({
    id: s.id,
    title: s.title,
    updatedAt: s.updated_at_ms,
    messages: bySession.get(s.id) ?? [],
  }));

  let activeId = prefs?.active_session_id ?? chatSessions[0]!.id;
  if (!chatSessions.some((s) => s.id === activeId)) {
    activeId = chatSessions[0]!.id;
  }

  return {
    version: 3,
    activeId,
    sessions: chatSessions,
  };
}

/** ChatStore → DB (세션 삭제·upsert·메시지 치환·활성 id) */
export async function persistChatStore(
  supabase: SupabaseClient<Database>,
  store: ChatStore,
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const uid = user.id;
  const sessionIds = store.sessions.map((s) => s.id);

  const { data: existing } = await supabase.from("chat_sessions").select("id").eq("user_id", uid);
  const existingIds = new Set((existing ?? []).map((r) => r.id));
  for (const id of existingIds) {
    if (!sessionIds.includes(id)) {
      await supabase.from("chat_sessions").delete().eq("id", id);
    }
  }

  for (const s of store.sessions) {
    const { error } = await supabase.from("chat_sessions").upsert(
      {
        id: s.id,
        user_id: uid,
        title: s.title,
        updated_at_ms: s.updatedAt,
      },
      { onConflict: "id" },
    );
    if (error) throw error;
  }

  for (const s of store.sessions) {
    await supabase.from("chat_messages").delete().eq("session_id", s.id);
    if (s.messages.length === 0) continue;
    const rows: Database["public"]["Tables"]["chat_messages"]["Insert"][] = s.messages.map(
      (m, i) => ({
        id: m.id,
        session_id: s.id,
        role: m.role,
        content: m.content,
        sort_index: i,
        mcp_tool_calls:
          m.mcpToolCalls != null
            ? (JSON.parse(JSON.stringify(m.mcpToolCalls)) as Json)
            : null,
      }),
    );
    const { error } = await supabase.from("chat_messages").insert(rows);
    if (error) throw error;
  }

  const { error: prefErr } = await supabase.from("user_chat_preferences").upsert(
    {
      user_id: uid,
      active_session_id: store.activeId,
    },
    { onConflict: "user_id" },
  );
  if (prefErr) throw prefErr;
}

/**
 * 첫 로드: DB 비어 있으면 localStorage → Supabase 이전 후 반환,
 * 없으면 초기 세션을 DB에 한 번 저장.
 */
export async function loadChatStoreWithMigration(
  supabase: SupabaseClient<Database>,
): Promise<ChatStore> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("인증되지 않았습니다.");
  }

  const { count, error: cErr } = await supabase
    .from("chat_sessions")
    .select("*", { count: "exact", head: true })
    .eq("user_id", user.id);

  if (cErr) throw cErr;

  if (count === 0 && typeof window !== "undefined") {
    if (hasLegacyChatLocalStorageKeys()) {
      const legacy = loadChatStoreFromLocalStorage();
      await persistChatStore(supabase, legacy);
      clearChatLocalStorage();
      return legacy;
    }
    const initial = createInitialStore();
    await persistChatStore(supabase, initial);
    return initial;
  }

  return fetchChatStore(supabase);
}
