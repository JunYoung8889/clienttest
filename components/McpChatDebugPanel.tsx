"use client";

import type { McpStatusResponse } from "@/lib/mcp-api-types";
import type { ChatMessage } from "@/lib/chat-storage";
import { useMemo, useState } from "react";

type Props = {
  messages: ChatMessage[];
  snapshot: McpStatusResponse | null;
  snapshotLoading: boolean;
};

/** 사이드바: 연결 상태 + 현재 세션의 MCP 도구 호출 요약 */
export function McpChatDebugPanel({
  messages,
  snapshot,
  snapshotLoading,
}: Props) {
  const [open, setOpen] = useState(false);

  const toolRows = useMemo(() => {
    const rows: {
      id: string;
      serverId: string;
      serverName?: string;
      tool: string;
      status: string;
      messageId: string;
    }[] = [];
    for (const m of messages) {
      if (!m.mcpToolCalls?.length) continue;
      for (const t of m.mcpToolCalls) {
        rows.push({
          id: t.id,
          serverId: t.serverId,
          serverName: t.serverName,
          tool: t.mcpToolName,
          status: t.status,
          messageId: m.id,
        });
      }
    }
    return rows;
  }, [messages]);

  const sessions = snapshot?.sessions ?? {};

  return (
    <div className="shrink-0 border-t border-zinc-200 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-950/50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-[10px] font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
        aria-expanded={open}
      >
        <span>MCP 디버그</span>
        <span className="text-zinc-400">{open ? "▼" : "▶"}</span>
      </button>
      {open ? (
        <div className="max-h-48 space-y-3 overflow-y-auto border-t border-zinc-200 px-2 py-2 text-[10px] dark:border-zinc-800">
          <p className="text-zinc-500 dark:text-zinc-500">
            여러 MCP 서버를 동시에 연결하면 도구 목록이 합쳐져 Gemini에 전달됩니다.
          </p>

          <div>
            <p className="mb-1 font-medium text-zinc-700 dark:text-zinc-300">연결 상태</p>
            {snapshotLoading ? (
              <p className="text-zinc-500">불러오는 중…</p>
            ) : Object.keys(sessions).length === 0 ? (
              <p className="text-zinc-500">없음 · MCP 설정에서 연결하세요.</p>
            ) : (
              <ul className="space-y-1 font-mono">
                {Object.entries(sessions).map(([id, s]) => (
                  <li key={id} className="break-all rounded bg-white/80 px-1.5 py-0.5 dark:bg-zinc-900/80">
                    <span className="text-zinc-600 dark:text-zinc-400">{id.slice(0, 8)}…</span>{" "}
                    <span
                      className={
                        s.status === "connected"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : s.status === "connecting"
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-red-700 dark:text-red-400"
                      }
                    >
                      {s.status}
                    </span>
                    {s.error ? (
                      <span className="block text-red-600 dark:text-red-400" title={s.error}>
                        {s.error.length > 80 ? `${s.error.slice(0, 80)}…` : s.error}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <p className="mb-1 font-medium text-zinc-700 dark:text-zinc-300">
              이 세션 도구 호출 ({toolRows.length})
            </p>
            {toolRows.length === 0 ? (
              <p className="text-zinc-500">기록 없음</p>
            ) : (
              <ul className="max-h-28 space-y-1 overflow-y-auto font-mono">
                {toolRows.map((r) => (
                  <li
                    key={`${r.messageId}-${r.id}`}
                    className="break-all rounded border border-zinc-200 bg-white/90 px-1.5 py-0.5 dark:border-zinc-700 dark:bg-zinc-900/90"
                  >
                    {r.serverName ?? r.serverId.slice(0, 6)} · {r.tool}{" "}
                    <span className="text-zinc-500">({r.status})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
