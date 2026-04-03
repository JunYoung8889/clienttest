import {
  createInitialMcpServerStore,
  loadMcpServerStoreFromLocalStorage,
  clearMcpServerLocalStorage,
  hasLegacyMcpServerLocalStorageKey,
  type McpServer,
  type McpServerStore,
} from "@/lib/mcp-server-storage";
import type { Database } from "@/lib/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

function rowToMcpServer(
  row: Database["public"]["Tables"]["mcp_servers"]["Row"],
): McpServer {
  if (row.transport === "streamable-http") {
    const headers =
      row.headers && typeof row.headers === "object" && !Array.isArray(row.headers)
        ? (row.headers as Record<string, string>)
        : {};
    return {
      id: row.id,
      name: row.name,
      transport: "streamable-http",
      url: row.url ?? "",
      headers,
    };
  }
  const args = Array.isArray(row.args) ? (row.args as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const env =
    row.env && typeof row.env === "object" && !Array.isArray(row.env)
      ? (row.env as Record<string, string>)
      : {};
  return {
    id: row.id,
    name: row.name,
    transport: "stdio",
    command: row.command ?? "",
    args,
    env,
  };
}

export async function fetchMcpServerStore(
  supabase: SupabaseClient<Database>,
): Promise<McpServerStore> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return createInitialMcpServerStore();

  const { data: rows, error } = await supabase
    .from("mcp_servers")
    .select("*")
    .eq("user_id", user.id)
    .order("sort_index", { ascending: true });

  if (error) throw error;
  if (!rows?.length) return createInitialMcpServerStore();

  const servers: McpServer[] = rows.map(rowToMcpServer);
  return { version: 1, servers };
}

export async function persistMcpServerStore(
  supabase: SupabaseClient<Database>,
  store: McpServerStore,
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: existing } = await supabase.from("mcp_servers").select("id").eq("user_id", user.id);
  const nextIds = new Set(store.servers.map((s) => s.id));
  for (const r of existing ?? []) {
    if (!nextIds.has(r.id)) {
      await supabase.from("mcp_servers").delete().eq("id", r.id);
    }
  }

  let sortIndex = 0;
  for (const s of store.servers) {
    const base = {
      id: s.id,
      user_id: user.id,
      name: s.name,
      sort_index: sortIndex++,
      updated_at: new Date().toISOString(),
    };
    if (s.transport === "streamable-http") {
      const { error } = await supabase.from("mcp_servers").upsert(
        {
          ...base,
          transport: "streamable-http" as const,
          url: s.url,
          headers: s.headers as Database["public"]["Tables"]["mcp_servers"]["Insert"]["headers"],
          command: "",
          args: [],
          env: {},
        },
        { onConflict: "id" },
      );
      if (error) throw error;
    } else {
      const { error } = await supabase.from("mcp_servers").upsert(
        {
          ...base,
          transport: "stdio" as const,
          url: "",
          headers: {},
          command: s.command,
          args: s.args,
          env: s.env as Database["public"]["Tables"]["mcp_servers"]["Insert"]["env"],
        },
        { onConflict: "id" },
      );
      if (error) throw error;
    }
  }
}

export async function loadMcpServerStoreWithMigration(
  supabase: SupabaseClient<Database>,
): Promise<McpServerStore> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return createInitialMcpServerStore();

  const { count, error: cErr } = await supabase
    .from("mcp_servers")
    .select("*", { count: "exact", head: true })
    .eq("user_id", user.id);

  if (cErr) throw cErr;

  if (count === 0 && typeof window !== "undefined" && hasLegacyMcpServerLocalStorageKey()) {
    const legacy = loadMcpServerStoreFromLocalStorage();
    if (legacy.servers.length > 0) {
      await persistMcpServerStore(supabase, legacy);
      clearMcpServerLocalStorage();
      return legacy;
    }
  }

  return fetchMcpServerStore(supabase);
}
