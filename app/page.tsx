"use client";

import { AssistantMarkdown } from "@/components/AssistantMarkdown";
import { McpChatDebugPanel } from "@/components/McpChatDebugPanel";
import { McpToolCallCards } from "@/components/McpToolCallCards";
import { useMcpConnection } from "@/components/McpConnectionProvider";
import { LocalStorageUsage } from "@/components/LocalStorageUsage";
import { useSupabase } from "@/components/SupabaseProvider";
import { chatMessagesToApiPayload } from "@/lib/chat-api-messages";
import { formatUserFacingError } from "@/lib/client-errors";
import type { McpApprovalCallPayload } from "@/lib/chat-mcp-types";
import { consumeChatMcpNdjsonStream, consumeChatNdjsonStream } from "@/lib/chat-ndjson";
import {
  addSession,
  clearActiveSessionMessages,
  createId,
  createInitialStore,
  deleteSession,
  getActiveSession,
  loadChatStoreFromLocalStorage,
  saveChatStoreToLocalStorage,
  type ChatMessage,
  type ChatStore,
  type McpToolCallRecord,
  selectSession,
  setActiveMessages,
  setSessionTitle,
  sortedSessions,
} from "@/lib/chat-storage";
import { loadChatStoreWithMigration, persistChatStore } from "@/lib/chat-supabase-repository";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export default function Home() {
  const { supabase, storageMode, authReady, authWarning } = useSupabase();
  const { snapshot: mcpSnapshot, loading: mcpSnapshotLoading } = useMcpConnection();
  const mcpConnectedCount = useMemo(() => {
    if (!mcpSnapshot?.sessions) return 0;
    return Object.values(mcpSnapshot.sessions).filter((s) => s.status === "connected")
      .length;
  }, [mcpSnapshot]);

  const [store, setStore] = useState<ChatStore>(createInitialStore);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const sessionItemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  /** MCP 승인 대기 중 재실행에 필요한 동일 대화 컨텍스트 */
  const pendingMcpRef = useRef<{
    historyForApi: { role: "user" | "assistant"; content: string }[];
    calls: McpApprovalCallPayload[];
    toolMessageId: string;
    /** 승인 후 체인 실행 시 사용할 연결된 MCP 서버 ID 목록 */
    mcpServerIds: string[];
  } | null>(null);

  /** 연결된 MCP 세션을 Gemini 도구로 넘길지 여부 */
  const [mcpToolsEnabled, setMcpToolsEnabled] = useState(true);
  /** 승인 UI 표시용 — ref만 쓰면 리렌더가 없어 버튼이 안 보임 */
  const [pendingToolMessageId, setPendingToolMessageId] = useState<string | null>(
    null,
  );
  /** MCP 단계별 진행 문구 (도구 실행 / 스트리밍 등) */
  const [mcpProgress, setMcpProgress] = useState<string | null>(null);

  const connectedMcpEntries = useMemo(() => {
    if (!mcpSnapshot?.sessions) return [];
    return Object.entries(mcpSnapshot.sessions).filter(
      ([, s]) => s.status === "connected",
    );
  }, [mcpSnapshot]);

  const messages = useMemo(
    () => getActiveSession(store)?.messages ?? [],
    [store],
  );

  useEffect(() => {
    if (!authReady) return;
    if (storageMode === "local") {
      setStore(loadChatStoreFromLocalStorage());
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
        const s = await loadChatStoreWithMigration(supabase);
        if (!cancelled) setStore(s);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "채팅 데이터를 불러오지 못했습니다.");
        }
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
      const t = setTimeout(() => saveChatStoreToLocalStorage(store), 480);
      return () => clearTimeout(t);
    }
    if (!supabase) return;
    const t = setTimeout(() => {
      void persistChatStore(supabase, store).catch(() => {
        /* 네트워크·RLS 오류는 조용히 무시 */
      });
    }, 480);
    return () => clearTimeout(t);
  }, [store, hydrated, authReady, storageMode, supabase]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  /** 사이드바에서 현재 선택된 채팅이 보이도록 목록 스크롤 */
  useEffect(() => {
    const el = sessionItemRefs.current.get(store.activeId);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [store.activeId, store.sessions.length]);

  const patchMessages = useCallback(
    (updater: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])) => {
      setStore((prev) => {
        const cur = getActiveSession(prev)?.messages ?? [];
        const next = typeof updater === "function" ? updater(cur) : updater;
        return setActiveMessages(prev, next);
      });
    },
    [],
  );

  const handleNewChat = useCallback(() => {
    if (isSending) return;
    setError(null);
    pendingMcpRef.current = null;
    setPendingToolMessageId(null);
    setMcpProgress(null);
    setStore((s) => addSession(s));
  }, [isSending]);

  const handleSelectSession = useCallback(
    (id: string) => {
      if (isSending) return;
      setError(null);
      pendingMcpRef.current = null;
      setPendingToolMessageId(null);
      setMcpProgress(null);
      setStore((s) => selectSession(s, id));
    },
    [isSending],
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      if (isSending) return;
      if (typeof window !== "undefined") {
        const ok = window.confirm("이 채팅을 삭제할까요?");
        if (!ok) return;
      }
      setError(null);
      setStore((s) => deleteSession(s, id));
    },
    [isSending],
  );

  const handleClearChat = useCallback(() => {
    if (isSending) return;
    if (typeof window !== "undefined") {
      const ok = window.confirm("현재 대화의 메시지를 모두 지울까요?");
      if (!ok) return;
    }
    setError(null);
    pendingMcpRef.current = null;
    setPendingToolMessageId(null);
    setMcpProgress(null);
    setStore((s) => clearActiveSessionMessages(s));
  }, [isSending]);

  const runTitleJob = useCallback(
    (
      sessionIdForTitle: string,
      finalForTitle: { role: "user" | "assistant"; content: string }[],
    ) => {
      void (async () => {
        try {
          const titleRes = await fetch("/api/chat/title", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              messages: finalForTitle.map(({ role, content }) => ({ role, content })),
            }),
          });
          if (!titleRes.ok) return;
          const data = (await titleRes.json()) as { title?: string };
          const t = data.title?.trim();
          if (!t) return;
          setStore((prev) => {
            if (!prev.sessions.some((s) => s.id === sessionIdForTitle)) return prev;
            return setSessionTitle(prev, sessionIdForTitle, t);
          });
        } catch {
          // 제목 생성 실패는 채팅 성공에 영향 없음
        }
      })();
    },
    [],
  );

  const rejectMcpApproval = useCallback(() => {
    const p = pendingMcpRef.current;
    if (!p) return;
    pendingMcpRef.current = null;
    setPendingToolMessageId(null);
    patchMessages((prev) =>
      prev.map((m) =>
        m.id === p.toolMessageId && m.mcpToolCalls
          ? {
              ...m,
              mcpToolCalls: m.mcpToolCalls.map((t) => ({ ...t, status: "rejected" as const })),
            }
          : m,
      ),
    );
  }, [patchMessages]);

  const approveMcpCalls = useCallback(async () => {
    const p = pendingMcpRef.current;
    if (!p || isSending) return;
    pendingMcpRef.current = null;
    setPendingToolMessageId(null);
    setIsSending(true);
    setError(null);
    setMcpProgress("MCP 도구 실행 중…");
    const finalAssistantId = createId();
    patchMessages((prev) => [...prev, { id: finalAssistantId, role: "assistant", content: "" }]);

    const sessionIdForTitle = store.activeId;
    const ac = new AbortController();
    const abortTid = setTimeout(() => ac.abort(), 180_000);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: p.historyForApi,
          mcpApprovedCalls: p.calls,
          mcpExecuteServerIds: p.mcpServerIds,
        }),
        signal: ac.signal,
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errJson?.error ?? `요청 실패 (${res.status})`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("응답 본문을 읽을 수 없습니다.");

      let displayText = "";
      await consumeChatMcpNdjsonStream(
        reader,
        (delta) => {
          displayText += delta;
          patchMessages((prev) => {
            const copy = [...prev];
            const idx = copy.findIndex((m) => m.id === finalAssistantId);
            if (idx >= 0) {
              copy[idx] = { ...copy[idx]!, content: displayText };
            }
            return copy;
          });
        },
        (results) => {
          setMcpProgress("답변 스트리밍 중…");
          patchMessages((prev) =>
            prev.map((m) => {
              if (m.id !== p.toolMessageId || !m.mcpToolCalls) return m;
              const base = m.mcpToolCalls;
              const len = Math.max(base.length, results.length);
              const next: McpToolCallRecord[] = [];
              for (let i = 0; i < len; i++) {
                const r = results[i];
                const existing = base[i];
                if (r && existing) {
                  next.push({
                    ...existing,
                    status: r.ok ? ("done" as const) : ("error" as const),
                    result: r.ok ? r.output : undefined,
                    error: r.ok ? undefined : r.error,
                  });
                } else if (r && !existing) {
                  // 체인으로 추가 실행된 도구 (승인 목록보다 많은 결과)
                  next.push({
                    id: createId(),
                    serverId: r.serverId || "",
                    geminiName: `mcp_chained_${i}`,
                    mcpToolName: r.mcpToolName,
                    args: {},
                    status: r.ok ? ("done" as const) : ("error" as const),
                    result: r.ok ? r.output : undefined,
                    error: r.ok ? undefined : r.error,
                  });
                } else if (existing && !r) {
                  next.push(existing);
                }
              }
              return { ...m, mcpToolCalls: next };
            }),
          );
        },
      );

      runTitleJob(sessionIdForTitle, [
        ...p.historyForApi,
        { role: "assistant", content: displayText },
      ]);
    } catch (e) {
      setError(formatUserFacingError(e));
      patchMessages((prev) => prev.filter((m) => m.id !== finalAssistantId));
    } finally {
      clearTimeout(abortTid);
      setIsSending(false);
      setMcpProgress(null);
    }
  }, [isSending, patchMessages, store, runTitleJob]);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || isSending) return;

    const sessionMessages = getActiveSession(store)?.messages ?? [];
    const sessionIdForTitle = store.activeId;

    setError(null);
    const userMsg: ChatMessage = {
      id: createId(),
      role: "user",
      content: text,
    };

    const historyForApi = chatMessagesToApiPayload([...sessionMessages, userMsg]);

    const mcpServerIds = mcpToolsEnabled
      ? connectedMcpEntries.map(([id]) => id)
      : [];

    setInput("");
    setIsSending(true);
    patchMessages((prev) => [
      ...prev,
      userMsg,
      { id: createId(), role: "assistant", content: "" },
    ]);

    try {
      if (mcpServerIds.length > 0) {
        setMcpProgress("Gemini·MCP 제안 요청 중…");
        const ac = new AbortController();
        const abortTid = setTimeout(() => ac.abort(), 120_000);
        let res: Response;
        try {
          res = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: historyForApi, mcpServerIds }),
            signal: ac.signal,
          });
        } finally {
          clearTimeout(abortTid);
        }

        const ct = res.headers.get("content-type") ?? "";

        if (ct.includes("application/json")) {
          const data = (await res.json()) as {
            error?: string;
            mode?: string;
            text?: string;
            calls?: McpApprovalCallPayload[];
          };
          if (!res.ok) {
            throw new Error(data.error ?? `요청 실패 (${res.status})`);
          }

          if (data.mode === "mcp_approval" && data.calls?.length) {
            const toolMessageId = createId();
            const records: McpToolCallRecord[] = data.calls.map((c) => ({
              id: createId(),
              serverId: c.serverId,
              serverName: c.serverName,
              geminiName: c.geminiName,
              mcpToolName: c.mcpToolName,
              args: c.args ?? {},
              status: "pending" as const,
            }));
            pendingMcpRef.current = {
              historyForApi,
              calls: data.calls,
              toolMessageId,
              mcpServerIds,
            };
            setPendingToolMessageId(toolMessageId);
            patchMessages((prev) => {
              const copy = [...prev];
              copy.pop();
              copy.push({
                id: toolMessageId,
                role: "assistant",
                content: "",
                mcpToolCalls: records,
              });
              return copy;
            });
            return;
          }

          if (data.mode === "mcp_text") {
            const t = data.text ?? "";
            patchMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === "assistant") {
                copy[copy.length - 1] = { ...last, content: t };
              }
              return copy;
            });
            runTitleJob(
              sessionIdForTitle,
              chatMessagesToApiPayload([
                ...sessionMessages,
                userMsg,
                { id: createId(), role: "assistant", content: t },
              ]),
            );
            return;
          }

          throw new Error(data.error ?? "MCP 응답을 처리할 수 없습니다.");
        }

        if (mcpServerIds.length > 0) {
          throw new Error("MCP 요청에 대한 응답 형식이 올바르지 않습니다.");
        }
      }

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: historyForApi }),
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errJson?.error ?? `요청 실패 (${res.status})`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("응답 본문을 읽을 수 없습니다.");

      let displayText = "";
      await consumeChatNdjsonStream(reader, (delta) => {
        displayText += delta;
        patchMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last?.role === "assistant") {
            copy[copy.length - 1] = { ...last, content: displayText };
          }
          return copy;
        });
      });

      runTitleJob(
        sessionIdForTitle,
        chatMessagesToApiPayload([
          ...sessionMessages,
          userMsg,
          { id: createId(), role: "assistant", content: displayText },
        ]),
      );
    } catch (e) {
      setError(formatUserFacingError(e));
      patchMessages((prev) => {
        const withoutEmptyAssistant = [...prev];
        const last = withoutEmptyAssistant[withoutEmptyAssistant.length - 1];
        if (last?.role === "assistant" && last.content === "") {
          withoutEmptyAssistant.pop();
        }
        return withoutEmptyAssistant;
      });
    } finally {
      setIsSending(false);
      setMcpProgress(null);
    }
  }, [
    input,
    isSending,
    store,
    patchMessages,
    mcpToolsEnabled,
    connectedMcpEntries,
    runTitleJob,
  ]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  const sessionList = useMemo(() => sortedSessions(store), [store]);

  if (!authReady || !hydrated) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
        <p className="text-sm text-zinc-500">Supabase에 연결하는 중…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-zinc-50 font-sans text-zinc-900 md:h-[100dvh] md:max-h-[100dvh] md:min-h-0 md:flex-row md:overflow-hidden dark:bg-zinc-950 dark:text-zinc-100">
      {authWarning ? (
        <div
          className="shrink-0 border-b border-amber-300/90 bg-amber-50 px-4 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
          role="status"
        >
          {authWarning}
        </div>
      ) : null}
      <aside className="flex max-h-[min(42vh,20rem)] min-h-0 shrink-0 flex-col overflow-hidden border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 md:h-full md:max-h-none md:w-60 md:border-b-0 md:border-r">
        <div className="shrink-0 flex flex-wrap items-center gap-2 border-b border-zinc-100 p-2 dark:border-zinc-800">
          <button
            type="button"
            onClick={handleNewChat}
            disabled={isSending}
            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
          >
            새 채팅
          </button>
          <button
            type="button"
            onClick={handleClearChat}
            disabled={isSending || messages.length === 0}
            className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            대화 초기화
          </button>
        </div>
        <p className="shrink-0 px-2 pt-1 text-[10px] text-zinc-400 dark:text-zinc-500">
          채팅 목록
        </p>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden px-1 py-1 [scrollbar-gutter:stable]">
          {sessionList.map((s) => {
            const active = s.id === store.activeId;
            return (
              <li
                key={s.id}
                ref={(el) => {
                  const m = sessionItemRefs.current;
                  if (el) m.set(s.id, el);
                  else m.delete(s.id);
                }}
                className="group flex items-stretch gap-0.5"
              >
                <button
                  type="button"
                  onClick={() => handleSelectSession(s.id)}
                  disabled={isSending}
                  title={s.title}
                  className={`min-w-0 flex-1 truncate rounded-lg px-2 py-2 text-left text-xs transition ${
                    active
                      ? "bg-zinc-200 font-medium dark:bg-zinc-700"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  } disabled:opacity-50`}
                >
                  {s.title || "새 채팅"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSession(s.id)}
                  disabled={isSending}
                  className="shrink-0 rounded-lg px-1.5 text-[10px] text-zinc-500 hover:bg-red-100 hover:text-red-800 disabled:opacity-50 dark:hover:bg-red-950 dark:hover:text-red-300"
                  aria-label="채팅 삭제"
                >
                  삭제
                </button>
              </li>
            );
          })}
        </ul>
        <LocalStorageUsage
          revision={store}
          syncTarget={storageMode === "supabase" ? "supabase" : "local"}
        />
        <McpChatDebugPanel
          messages={messages}
          snapshot={mcpSnapshot}
          snapshotLoading={mcpSnapshotLoading}
        />
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="shrink-0 border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-lg font-semibold tracking-tight">Gemini 채팅</h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                gemini-2.5-flash-lite ·{" "}
                {storageMode === "supabase"
                  ? "대화는 Supabase에 동기화됩니다"
                  : "대화는 이 브라우저에만 저장됩니다"}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400" title="서버에 연결된 MCP 세션 수">
                MCP 연결 {mcpConnectedCount}
              </span>
              <Link
                href="/mcp"
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
                aria-label="MCP 서버 설정"
              >
                MCP 설정
              </Link>
            </div>
          </div>
        </header>

        {mcpProgress ? (
          <div
            className="shrink-0 border-b border-amber-200/80 bg-amber-50/90 dark:border-amber-900/50 dark:bg-amber-950/30"
            role="status"
            aria-live="polite"
          >
            <div
              className="h-0.5 w-full animate-pulse bg-gradient-to-r from-amber-400/0 via-amber-500 to-amber-400/0 dark:from-amber-600/0 dark:via-amber-400 dark:to-amber-600/0"
              aria-hidden
            />
            <p className="px-4 py-2 text-sm text-amber-950 dark:text-amber-100">{mcpProgress}</p>
          </div>
        ) : null}

        <div
          ref={listRef}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 sm:px-6"
          aria-live="polite"
        >
          {messages.length === 0 ? (
            <p className="text-sm text-zinc-500">메시지를 입력하고 전송해 보세요.</p>
          ) : (
            messages.map((m, i) => {
              const isLast = i === messages.length - 1;
              const streamingAssistant =
                isSending && isLast && m.role === "assistant";

              return (
                <div
                  key={m.id}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`rounded-2xl leading-relaxed ${
                      m.role === "user"
                        ? "max-w-[min(100%,42rem)] whitespace-pre-wrap bg-zinc-900 px-5 py-3 text-base text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : m.mcpToolCalls?.length
                          ? "max-w-[min(100%,56rem)] border border-zinc-200 bg-white px-5 py-4 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                          : "max-w-[min(100%,48rem)] border border-zinc-200 bg-white px-5 py-3 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    }`}
                  >
                    {m.role === "user" ? (
                      m.content
                    ) : (
                      <div className="space-y-3">
                        {m.content.trim() !== "" || (streamingAssistant && !m.mcpToolCalls?.length) ? (
                          <AssistantMarkdown
                            content={m.content}
                            isStreaming={streamingAssistant}
                          />
                        ) : null}
                        {m.mcpToolCalls?.length ? (
                          <div className="space-y-3">
                            {m.mcpToolCalls.some((x) => x.status === "pending") ? (
                              <p className="text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
                                아래 <strong className="text-zinc-800 dark:text-zinc-200">입력 인자</strong>만
                                확인한 뒤 승인해 주세요. 승인하면 도구가 실행되고, 이어서 Gemini 답변이
                                말풍선으로 표시됩니다.
                              </p>
                            ) : null}
                            <McpToolCallCards
                              calls={m.mcpToolCalls}
                              showApprovalActions={
                                Boolean(
                                  m.mcpToolCalls.some((x) => x.status === "pending") &&
                                    pendingToolMessageId === m.id,
                                )
                              }
                              isSending={isSending}
                              onApprove={() => void approveMcpCalls()}
                              onReject={rejectMcpApproval}
                            />
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {error ? (
          <div
            className="mx-4 mb-2 shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        <div className="shrink-0 border-t border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto mb-2 flex max-w-4xl flex-wrap items-center gap-3 text-sm text-zinc-600 dark:text-zinc-400">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={mcpToolsEnabled}
                onChange={(e) => setMcpToolsEnabled(e.target.checked)}
                disabled={isSending}
                className="rounded border-zinc-400"
              />
              <span>
                MCP 도구 사용 ({connectedMcpEntries.length}개 연결됨)
              </span>
            </label>
          </div>
          <div className="mx-auto flex max-w-4xl gap-3">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="메시지를 입력… (Enter 전송, Shift+Enter 줄바꿈)"
              rows={3}
              className="min-h-[4.5rem] flex-1 resize-y rounded-xl border border-zinc-300 bg-white px-4 py-3 text-base outline-none ring-zinc-400 focus:border-zinc-500 focus:ring-2 dark:border-zinc-600 dark:bg-zinc-950 dark:focus:border-zinc-500"
              disabled={isSending}
              aria-label="채팅 입력"
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={isSending || !input.trim()}
              className="shrink-0 self-end rounded-xl bg-zinc-900 px-5 py-2.5 text-base font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {isSending ? "응답 중…" : "전송"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
