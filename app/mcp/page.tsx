"use client";

import { useMcpConnection } from "@/components/McpConnectionProvider";
import { useSupabase } from "@/components/SupabaseProvider";
import type { McpSessionSnapshot } from "@/lib/mcp-api-types";
import {
  loadMcpServerStoreWithMigration,
  persistMcpServerStore,
} from "@/lib/mcp-server-supabase-repository";
import {
  addServer,
  createDefaultServer,
  deleteServer,
  exportMcpServerStoreJson,
  importMcpServerStoreJson,
  loadMcpServerStoreFromLocalStorage,
  saveMcpServerStoreToLocalStorage,
  type McpServer,
  type McpServerStore,
  type McpTransport,
  toStdio,
  toStreamableHttp,
  updateServer,
} from "@/lib/mcp-server-storage";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** KV 편집용 행 (빈 키는 저장 시 제외) */
type KeyValueRow = { key: string; value: string };

function recordToRows(rec: Record<string, string>): KeyValueRow[] {
  return Object.entries(rec).map(([key, value]) => ({ key, value }));
}

function rowsToRecord(rows: KeyValueRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { key, value } of rows) {
    const k = key.trim();
    if (!k) continue;
    out[k] = value;
  }
  return out;
}

function KeyValueEditor({
  label,
  rows,
  onChange,
}: {
  label: string;
  rows: KeyValueRow[];
  onChange: (next: KeyValueRow[]) => void;
}) {
  const updateRow = (i: number, patch: Partial<KeyValueRow>) => {
    const next = rows.map((r, j) => (j === i ? { ...r, ...patch } : r));
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{label}</span>
        <button
          type="button"
          onClick={() => onChange([...rows, { key: "", value: "" }])}
          className="rounded-md border border-zinc-300 px-2 py-1 text-[11px] text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          행 추가
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="text-[11px] text-zinc-400">항목이 없습니다. 필요하면 «행 추가»를 누르세요.</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((row, i) => (
            <li key={i} className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={row.key}
                onChange={(e) => updateRow(i, { key: e.target.value })}
                placeholder="키"
                className="min-w-[6rem] flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs dark:border-zinc-600 dark:bg-zinc-950"
                aria-label={`${label} 키 ${i + 1}`}
              />
              <input
                type="text"
                value={row.value}
                onChange={(e) => updateRow(i, { value: e.target.value })}
                placeholder="값"
                className="min-w-[8rem] flex-[2] rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs dark:border-zinc-600 dark:bg-zinc-950"
                aria-label={`${label} 값 ${i + 1}`}
              />
              <button
                type="button"
                onClick={() => onChange(rows.filter((_, j) => j !== i))}
                className="shrink-0 rounded-md px-2 py-1 text-[11px] text-zinc-500 hover:bg-red-100 hover:text-red-800 dark:hover:bg-red-950 dark:hover:text-red-300"
              >
                삭제
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function statusLabel(s: McpSessionSnapshot["status"] | "idle"): string {
  switch (s) {
    case "idle":
      return "미연결";
    case "connecting":
      return "연결 중";
    case "connected":
      return "연결됨";
    case "error":
      return "오류";
    default:
      return s;
  }
}

function toolName(t: unknown): string {
  if (t != null && typeof t === "object" && "name" in t && typeof (t as { name: unknown }).name === "string") {
    return (t as { name: string }).name;
  }
  return "?";
}

function promptName(p: unknown): string {
  return toolName(p);
}

function resourceUri(r: unknown): string {
  if (r != null && typeof r === "object" && "uri" in r && typeof (r as { uri: unknown }).uri === "string") {
    return (r as { uri: string }).uri;
  }
  return "?";
}

export default function McpServersPage() {
  const { supabase, storageMode, authReady, authWarning } = useSupabase();
  const { snapshot, refresh } = useMcpConnection();
  const [store, setStore] = useState<McpServerStore>(() => ({
    version: 1,
    servers: [],
  }));
  const [hydrated, setHydrated] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [headerRows, setHeaderRows] = useState<KeyValueRow[]>([]);
  const [envRows, setEnvRows] = useState<KeyValueRow[]>([]);
  const [argsText, setArgsText] = useState("");
  const [connectBusy, setConnectBusy] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [testToolName, setTestToolName] = useState("");
  const [testToolArgs, setTestToolArgs] = useState("{}");
  const [testPromptName, setTestPromptName] = useState("");
  const [testPromptArgs, setTestPromptArgs] = useState("{}");
  const [testResourceUri, setTestResourceUri] = useState("");
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!authReady) return;
    if (storageMode === "local") {
      setStore(loadMcpServerStoreFromLocalStorage());
      setHydrated(true);
      return;
    }
    if (!supabase) {
      setHydrated(true);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const s = await loadMcpServerStoreWithMigration(supabase);
        if (!cancelled) setStore(s);
      } catch {
        /* 조용히 초기값 유지 */
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, storageMode, supabase]);

  useEffect(() => {
    if (!hydrated || !authReady) return;
    if (storageMode === "local") {
      const t = setTimeout(() => saveMcpServerStoreToLocalStorage(store), 480);
      return () => clearTimeout(t);
    }
    if (!supabase) return;
    const t = setTimeout(() => {
      void persistMcpServerStore(supabase, store).catch(() => {
        /* 무시 */
      });
    }, 480);
    return () => clearTimeout(t);
  }, [store, hydrated, authReady, storageMode, supabase]);

  const editing = useMemo(
    () => store.servers.find((s) => s.id === editingId) ?? null,
    [store.servers, editingId],
  );

  const sess = useMemo(() => {
    if (!editing) return undefined;
    return snapshot?.sessions[editing.id];
  }, [editing, snapshot]);

  const toolList = sess?.tools ?? [];
  const promptList = sess?.prompts ?? [];
  const resourceList = sess?.resources ?? [];
  const effectiveToolName = testToolName || (toolList[0] ? toolName(toolList[0]) : "");
  const effectivePromptName = testPromptName || (promptList[0] ? promptName(promptList[0]) : "");
  const effectiveResourceUri =
    testResourceUri || (resourceList[0] ? resourceUri(resourceList[0]) : "");

  useEffect(() => {
    if (!editing) {
      setHeaderRows([]);
      setEnvRows([]);
      setArgsText("");
      return;
    }
    if (editing.transport === "streamable-http") {
      setHeaderRows(recordToRows(editing.headers));
      setEnvRows([]);
      setArgsText("");
    } else {
      setHeaderRows([]);
      setEnvRows(recordToRows(editing.env));
      setArgsText(editing.args.join("\n"));
    }
  }, [editing]);

  const sessionOf = useCallback(
    (id: string): McpSessionSnapshot | undefined => snapshot?.sessions[id],
    [snapshot],
  );

  const commitServer = useCallback((next: McpServer) => {
    setStore((s) => updateServer(s, next));
  }, []);

  /** 저장소에 즉시 반영 */
  const handleSaveSettings = useCallback(() => {
    if (storageMode === "local") {
      saveMcpServerStoreToLocalStorage(store);
      setActionMsg("설정을 저장했습니다.");
      return;
    }
    if (!supabase) return;
    void (async () => {
      try {
        await persistMcpServerStore(supabase, store);
        setActionMsg("설정을 저장했습니다.");
      } catch (e) {
        setActionMsg(e instanceof Error ? e.message : "저장 실패");
      }
    })();
  }, [store, supabase, storageMode]);

  const handleAdd = useCallback(() => {
    const s = createDefaultServer();
    setStore((prev) => addServer(prev, s));
    setEditingId(s.id);
  }, []);

  const handleDelete = useCallback(
    (id: string) => {
      if (typeof window !== "undefined") {
        const ok = window.confirm("이 서버 설정을 삭제할까요?");
        if (!ok) return;
      }
      void (async () => {
        try {
          await fetch("/api/mcp/disconnect", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ serverId: id }),
          });
          await refresh();
        } catch {
          /* 무시 */
        }
      })();
      setStore((s) => deleteServer(s, id));
      setEditingId((cur) => (cur === id ? null : cur));
    },
    [refresh],
  );

  const handleExport = useCallback(() => {
    const json = exportMcpServerStoreJson(store);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mcp-servers.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }, [store]);

  const handleImportFile = useCallback(
    (file: File | null) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === "string" ? reader.result : "";
        const r = importMcpServerStoreJson(text);
        if (!r.ok) {
          setActionMsg(r.error);
          return;
        }
        if (typeof window !== "undefined") {
          const ok = window.confirm("현재 목록을 가져온 데이터로 덮어쓸까요?");
          if (!ok) return;
        }
        setStore(r.store);
        setEditingId(null);
        setActionMsg("가져오기를 완료했습니다.");
      };
      reader.readAsText(file, "utf-8");
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    [],
  );

  const handleConnect = useCallback(
    async (server: McpServer) => {
      setActionMsg(null);
      setConnectBusy(server.id);
      try {
        const res = await fetch("/api/mcp/connect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ server }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setActionMsg(data.error ?? `연결 실패 (${res.status})`);
          return;
        }
        setActionMsg("연결에 성공했습니다.");
        await refresh();
      } catch (e) {
        setActionMsg(e instanceof Error ? e.message : "연결 요청 실패");
      } finally {
        setConnectBusy(null);
      }
    },
    [refresh],
  );

  const handleDisconnect = useCallback(
    async (serverId: string) => {
      setActionMsg(null);
      try {
        await fetch("/api/mcp/disconnect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ serverId }),
        });
        await refresh();
        setActionMsg("연결을 해제했습니다.");
      } catch (e) {
        setActionMsg(e instanceof Error ? e.message : "연결 해제 실패");
      }
    },
    [refresh],
  );

  const handleRefreshLists = useCallback(
    async (serverId: string) => {
      setActionMsg(null);
      try {
        const res = await fetch("/api/mcp/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ serverId }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setActionMsg(data.error ?? "목록 갱신 실패");
          return;
        }
        await refresh();
        setActionMsg("도구·프롬프트·리소스 목록을 갱신했습니다.");
      } catch (e) {
        setActionMsg(e instanceof Error ? e.message : "갱신 실패");
      }
    },
    [refresh],
  );

  const runToolTest = useCallback(async () => {
    if (!editing) return;
    setTestOutput(null);
    if (!effectiveToolName) {
      setTestOutput("호출할 도구 이름이 없습니다.");
      return;
    }
    let args: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(testToolArgs || "{}") as unknown;
      if (parsed != null && typeof parsed === "object" && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>;
      }
    } catch {
      setTestOutput("인자 JSON 형식이 올바르지 않습니다.");
      return;
    }
    try {
      const res = await fetch("/api/mcp/tools/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverId: editing.id,
          name: effectiveToolName,
          arguments: args,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string };
      if (!res.ok) {
        setTestOutput(data.error ?? `오류 ${res.status}`);
        return;
      }
      setTestOutput(JSON.stringify(data.result, null, 2));
    } catch (e) {
      setTestOutput(e instanceof Error ? e.message : String(e));
    }
  }, [editing, effectiveToolName, testToolArgs]);

  const runPromptTest = useCallback(async () => {
    if (!editing) return;
    setTestOutput(null);
    if (!effectivePromptName) {
      setTestOutput("호출할 프롬프트 이름이 없습니다.");
      return;
    }
    let args: Record<string, unknown> | undefined;
    try {
      const parsed = JSON.parse(testPromptArgs || "{}") as unknown;
      if (parsed != null && typeof parsed === "object" && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>;
      }
    } catch {
      setTestOutput("인자 JSON 형식이 올바르지 않습니다.");
      return;
    }
    try {
      const res = await fetch("/api/mcp/prompts/get", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverId: editing.id,
          name: effectivePromptName,
          arguments: args,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string };
      if (!res.ok) {
        setTestOutput(data.error ?? `오류 ${res.status}`);
        return;
      }
      setTestOutput(JSON.stringify(data.result, null, 2));
    } catch (e) {
      setTestOutput(e instanceof Error ? e.message : String(e));
    }
  }, [editing, effectivePromptName, testPromptArgs]);

  const runResourceTest = useCallback(async () => {
    if (!editing) return;
    setTestOutput(null);
    if (!effectiveResourceUri) {
      setTestOutput("읽을 리소스 URI가 없습니다.");
      return;
    }
    try {
      const res = await fetch("/api/mcp/resources/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverId: editing.id,
          uri: effectiveResourceUri,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string };
      if (!res.ok) {
        setTestOutput(data.error ?? `오류 ${res.status}`);
        return;
      }
      setTestOutput(JSON.stringify(data.result, null, 2));
    } catch (e) {
      setTestOutput(e instanceof Error ? e.message : String(e));
    }
  }, [editing, effectiveResourceUri]);

  const uiStatus: McpSessionSnapshot["status"] | "idle" = sess?.status ?? "idle";

  useEffect(() => {
    setTestToolName("");
    setTestPromptName("");
    setTestResourceUri("");
    setTestToolArgs("{}");
    setTestPromptArgs("{}");
    setTestOutput(null);
  }, [editingId]);

  const transportLabel = (t: McpTransport) =>
    t === "streamable-http" ? "Streamable HTTP" : "stdio";

  if (!authReady || !hydrated) {
    return (
      <div className="min-h-[100dvh] bg-zinc-50 px-4 py-8 dark:bg-zinc-950">
        <p className="text-sm text-zinc-500">Supabase에 연결하는 중…</p>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {authWarning ? (
        <div
          className="border-b border-amber-300/90 bg-amber-50 px-4 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
          role="status"
        >
          {authWarning}
        </div>
      ) : null}
      <header className="border-b border-zinc-200 bg-white px-4 py-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-4xl flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">MCP 서버</h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              서버 목록은{" "}
              {storageMode === "supabase" ? "Supabase에 저장됩니다" : "이 브라우저(localStorage)에 저장됩니다"}. 연결은
              API Route(Node)에서 MCP SDK로 처리합니다.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              내보내기
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              가져오기
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => handleImportFile(e.target.files?.[0] ?? null)}
            />
            <Link
              href="/"
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              ← 채팅으로
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        {actionMsg ? (
          <p className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900">
            {actionMsg}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAdd}
            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
          >
            서버 추가
          </button>
        </div>

        <section aria-labelledby="mcp-list-heading">
          <h2 id="mcp-list-heading" className="mb-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            등록된 서버
          </h2>
          {store.servers.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 bg-white/50 px-4 py-8 text-center text-sm text-zinc-500 dark:border-zinc-600 dark:bg-zinc-900/50">
              등록된 서버가 없습니다. «서버 추가»로 추가하세요.
            </p>
          ) : (
            <ul className="space-y-2">
              {store.servers.map((s) => {
                const active = s.id === editingId;
                const st = sessionOf(s.id);
                const stLabel = statusLabel(st?.status ?? "idle");
                return (
                  <li
                    key={s.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm ${
                      active
                        ? "border-zinc-400 bg-zinc-100 dark:border-zinc-500 dark:bg-zinc-800"
                        : "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{s.name || "(이름 없음)"}</p>
                      <p className="text-[11px] text-zinc-500">
                        <span className="rounded bg-zinc-200 px-1.5 py-0.5 dark:bg-zinc-700">
                          {transportLabel(s.transport)}
                        </span>{" "}
                        <span
                          className={
                            st?.status === "connected"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : st?.status === "error"
                                ? "text-red-600 dark:text-red-400"
                                : ""
                          }
                        >
                          {stLabel}
                        </span>
                        {st?.status === "error" && st.error ? (
                          <span className="ml-1 text-red-500" title={st.error}>
                            ({st.error.slice(0, 48)}
                            {st.error.length > 48 ? "…" : ""})
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-1">
                      {st?.status === "connected" ? (
                        <button
                          type="button"
                          disabled={connectBusy === s.id}
                          onClick={() => void handleDisconnect(s.id)}
                          className="rounded-lg border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
                        >
                          연결 해제
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={connectBusy === s.id || st?.status === "connecting"}
                          onClick={() => void handleConnect(s)}
                          className="rounded-lg border border-emerald-600 px-2 py-1 text-xs text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-700 dark:text-emerald-200 dark:hover:bg-emerald-950"
                        >
                          {connectBusy === s.id || st?.status === "connecting" ? "연결 중…" : "연결"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingId(s.id)}
                        className="rounded-lg border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
                      >
                        편집
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s.id)}
                        className="rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-red-100 hover:text-red-800 dark:hover:bg-red-950 dark:hover:text-red-300"
                      >
                        삭제
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {editing ? (
          <section
            className="space-y-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
            aria-labelledby="mcp-edit-heading"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 pb-4 dark:border-zinc-800">
              <div className="min-w-0 flex-1">
                <h2 id="mcp-edit-heading" className="text-sm font-semibold">
                  서버 편집 · 연결 상태
                </h2>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  변경 사항은 입력할 때마다 자동 저장됩니다. «저장»으로 한 번 더 기록하고 완료 메시지를 표시합니다.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveSettings}
                className="shrink-0 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                저장
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="mcp-name" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  표시 이름
                </label>
                <input
                  id="mcp-name"
                  type="text"
                  value={editing.name}
                  onChange={(e) => commitServer({ ...editing, name: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-950"
                />
              </div>

              <div>
                <label htmlFor="mcp-transport" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  전송 방식
                </label>
                <select
                  id="mcp-transport"
                  value={editing.transport}
                  onChange={(e) => {
                    const t = e.target.value as McpTransport;
                    const base = { id: editing.id, name: editing.name };
                    if (t === "streamable-http") {
                      commitServer(toStreamableHttp(base, "", {}));
                    } else {
                      commitServer(toStdio(base, "", [], {}));
                    }
                  }}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-950"
                >
                  <option value="streamable-http">Streamable HTTP</option>
                  <option value="stdio">stdio</option>
                </select>
              </div>

              {editing.transport === "streamable-http" ? (
                <>
                  <div>
                    <label htmlFor="mcp-url" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      URL
                    </label>
                    <input
                      id="mcp-url"
                      type="url"
                      value={editing.url}
                      onChange={(e) => commitServer({ ...editing, url: e.target.value })}
                      placeholder="https://example.com/mcp"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-950"
                    />
                  </div>
                  <KeyValueEditor
                    label="HTTP 헤더"
                    rows={headerRows}
                    onChange={(rows) => {
                      setHeaderRows(rows);
                      commitServer({ ...editing, headers: rowsToRecord(rows) });
                    }}
                  />
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor="mcp-cmd" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      명령
                    </label>
                    <input
                      id="mcp-cmd"
                      type="text"
                      value={editing.command}
                      onChange={(e) => commitServer({ ...editing, command: e.target.value })}
                      placeholder="npx"
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-mono dark:border-zinc-600 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="mcp-args" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      인자 (줄마다 하나)
                    </label>
                    <textarea
                      id="mcp-args"
                      value={argsText}
                      onChange={(e) => {
                        const text = e.target.value;
                        setArgsText(text);
                        const args = text
                          .split(/\r?\n/)
                          .map((l) => l.trimEnd())
                          .filter((l) => l.length > 0);
                        commitServer({ ...editing, args });
                      }}
                      rows={4}
                      placeholder={`예: -y\n@modelcontextprotocol/server-filesystem\n/path/to/dir`}
                      className="w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-mono dark:border-zinc-600 dark:bg-zinc-950"
                    />
                  </div>
                  <KeyValueEditor
                    label="환경 변수"
                    rows={envRows}
                    onChange={(rows) => {
                      setEnvRows(rows);
                      commitServer({ ...editing, env: rowsToRecord(rows) });
                    }}
                  />
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
              <span className="text-xs text-zinc-600 dark:text-zinc-400">
                상태: <strong>{statusLabel(uiStatus)}</strong>
                {sess?.serverName ? ` · ${sess.serverName}` : ""}
                {sess?.serverVersion ? ` ${sess.serverVersion}` : ""}
              </span>
              {uiStatus === "connected" ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleRefreshLists(editing.id)}
                    className="rounded-lg border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
                  >
                    목록 새로고침
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDisconnect(editing.id)}
                    className="rounded-lg border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
                  >
                    연결 해제
                  </button>
                </>
              ) : uiStatus === "error" || uiStatus === "idle" ? (
                <button
                  type="button"
                  disabled={connectBusy === editing.id}
                  onClick={() => void handleConnect(editing)}
                  className="rounded-lg bg-zinc-900 px-2 py-1 text-xs text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {connectBusy === editing.id ? "연결 중…" : "연결"}
                </button>
              ) : null}
            </div>

            {sess?.status === "connected" ? (
              <div className="space-y-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Tools / Prompts / Resources</h3>
                <div className="grid gap-4 md:grid-cols-3">
                  <div>
                    <p className="mb-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Tools ({sess.tools?.length ?? 0})</p>
                    <ul className="max-h-40 overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 p-2 text-[11px] dark:border-zinc-600 dark:bg-zinc-950">
                      {(sess.tools ?? []).map((t, i) => (
                        <li key={i} className="truncate font-mono">
                          {toolName(t)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Prompts ({sess.prompts?.length ?? 0})
                    </p>
                    <ul className="max-h-40 overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 p-2 text-[11px] dark:border-zinc-600 dark:bg-zinc-950">
                      {(sess.prompts ?? []).map((t, i) => (
                        <li key={i} className="truncate font-mono">
                          {promptName(t)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Resources ({sess.resources?.length ?? 0})
                    </p>
                    <ul className="max-h-40 overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 p-2 text-[11px] dark:border-zinc-600 dark:bg-zinc-950">
                      {(sess.resources ?? []).map((t, i) => (
                        <li key={i} className="truncate font-mono">
                          {resourceUri(t)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    도구 실행
                  </h3>
                  <div className="rounded-lg border border-emerald-200/90 bg-emerald-50/90 p-3 text-xs leading-relaxed text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/35 dark:text-emerald-50">
                    <p className="font-semibold">연결만 되어 있으면 채팅에서 LLM이 처리합니다</p>
                    <p className="mt-1.5 opacity-95">
                      <Link
                        href="/"
                        className="font-medium text-emerald-800 underline decoration-emerald-600/60 underline-offset-2 hover:text-emerald-900 dark:text-emerald-200 dark:hover:text-white"
                      >
                        Gemini 채팅
                      </Link>
                      으로 가서 <strong>「MCP 도구 사용」</strong>을 켠 뒤, 평소처럼 질문하세요. 모델이 어떤 도구를
                      쓸지·인자에 무엇을 넣을지 정하고, 승인하면 실행됩니다. 여기서 JSON을 직접 적을 필요는
                      없습니다.
                    </p>
                  </div>

                  <details className="group rounded-lg border border-zinc-200 dark:border-zinc-600">
                    <summary className="cursor-pointer list-none px-3 py-2.5 text-xs font-medium text-zinc-600 marker:content-none dark:text-zinc-400 [&::-webkit-details-marker]:hidden">
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden className="text-zinc-400 transition group-open:rotate-90">
                          ▸
                        </span>
                        고급 · 서버 직접 호출 (디버그용 JSON)
                      </span>
                    </summary>
                    <div className="space-y-3 border-t border-zinc-100 p-3 dark:border-zinc-700">
                      <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
                        API를 수동으로 때려볼 때만 사용하세요. 일반 사용은 위 채팅 흐름이면 충분합니다.
                      </p>
                      <div className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-600 dark:bg-zinc-950/50">
                        <p className="mb-2 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">tools/call</p>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                          <label className="flex-1 text-[11px]">
                            이름
                            <select
                              value={effectiveToolName}
                              onChange={(e) => setTestToolName(e.target.value)}
                              className="mt-0.5 w-full rounded border border-zinc-300 bg-white px-2 py-1 font-mono dark:border-zinc-600 dark:bg-zinc-950"
                            >
                              {toolList.length === 0 ? (
                                <option value="">(도구 없음)</option>
                              ) : (
                                toolList.map((t, i) => (
                                  <option key={i} value={toolName(t)}>
                                    {toolName(t)}
                                  </option>
                                ))
                              )}
                            </select>
                          </label>
                          <label className="flex-[2] text-[11px]">
                            arguments (JSON)
                            <textarea
                              value={testToolArgs}
                              onChange={(e) => setTestToolArgs(e.target.value)}
                              rows={3}
                              spellCheck={false}
                              placeholder='{} 또는 도구 스키마에 맞게 — 예: {"name":"홍길동"}'
                              className="mt-0.5 w-full rounded border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-zinc-600 dark:bg-zinc-950"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => void runToolTest()}
                            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900"
                          >
                            실행
                          </button>
                        </div>
                      </div>
                      <div className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-600 dark:bg-zinc-950/50">
                        <p className="mb-2 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">prompts/get</p>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                          <label className="flex-1 text-[11px]">
                            이름
                            <select
                              value={effectivePromptName}
                              onChange={(e) => setTestPromptName(e.target.value)}
                              className="mt-0.5 w-full rounded border border-zinc-300 bg-white px-2 py-1 font-mono dark:border-zinc-600 dark:bg-zinc-950"
                            >
                              {promptList.length === 0 ? (
                                <option value="">(프롬프트 없음)</option>
                              ) : (
                                promptList.map((t, i) => (
                                  <option key={i} value={promptName(t)}>
                                    {promptName(t)}
                                  </option>
                                ))
                              )}
                            </select>
                          </label>
                          <label className="flex-[2] text-[11px]">
                            arguments (JSON)
                            <textarea
                              value={testPromptArgs}
                              onChange={(e) => setTestPromptArgs(e.target.value)}
                              rows={3}
                              spellCheck={false}
                              placeholder='{} 또는 프롬프트 변수 — 예: {"topic":"요약"}'
                              className="mt-0.5 w-full rounded border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-zinc-600 dark:bg-zinc-950"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => void runPromptTest()}
                            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900"
                          >
                            실행
                          </button>
                        </div>
                      </div>
                      <div className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-600 dark:bg-zinc-950/50">
                        <p className="mb-2 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">resources/read</p>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                          <label className="flex-1 text-[11px]">
                            URI
                            <select
                              value={effectiveResourceUri}
                              onChange={(e) => setTestResourceUri(e.target.value)}
                              className="mt-0.5 w-full rounded border border-zinc-300 bg-white px-2 py-1 font-mono dark:border-zinc-600 dark:bg-zinc-950"
                            >
                              {resourceList.length === 0 ? (
                                <option value="">(리소스 없음)</option>
                              ) : (
                                resourceList.map((t, i) => (
                                  <option key={i} value={resourceUri(t)}>
                                    {resourceUri(t)}
                                  </option>
                                ))
                              )}
                            </select>
                          </label>
                          <button
                            type="button"
                            onClick={() => void runResourceTest()}
                            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900"
                          >
                            실행
                          </button>
                        </div>
                      </div>
                    </div>
                  </details>
                  {testOutput ? (
                    <pre className="max-h-64 overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-[11px] text-zinc-800 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-200">
                      {testOutput}
                    </pre>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <p className="text-center text-xs text-zinc-400">
            목록에서 «편집»을 누르면 설정과 연결 테스트를 할 수 있습니다.
          </p>
        )}
      </main>
    </div>
  );
}
