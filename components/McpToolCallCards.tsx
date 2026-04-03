"use client";

import type { McpToolCallRecord } from "@/lib/chat-storage";
import { formatMcpToolResultForChat } from "@/lib/mcp-tool-display";

type Props = {
  calls: McpToolCallRecord[];
  /** 이 메시지에서 승인 버튼을 띄울지 */
  showApprovalActions: boolean;
  isSending: boolean;
  onApprove: () => void;
  onReject: () => void;
};

function ArgsPreview({ args }: { args: Record<string, unknown> }) {
  const keys = Object.keys(args);
  if (keys.length === 0) {
    return (
      <p className="text-sm italic text-zinc-500 dark:text-zinc-500">인자 없음</p>
    );
  }
  return (
    <dl className="space-y-2 text-sm">
      {keys.map((k) => (
        <div key={k} className="grid gap-1 sm:grid-cols-[minmax(0,9rem)_1fr] sm:gap-3">
          <dt className="shrink-0 font-medium text-zinc-500 dark:text-zinc-400">{k}</dt>
          <dd className="min-w-0 break-all font-mono text-[0.95rem] text-zinc-800 dark:text-zinc-200">
            {typeof args[k] === "object"
              ? JSON.stringify(args[k])
              : String(args[k])}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ResultBubble({ record }: { record: McpToolCallRecord }) {
  if (record.status === "pending" || record.status === "rejected") return null;

  const isErr = record.status === "error";
  const body =
    isErr && record.error
      ? record.error
      : !isErr
        ? formatMcpToolResultForChat(record.result)
        : "";

  return (
    <div
      className={`mt-3 rounded-xl border px-4 py-3 text-sm leading-relaxed ${
        isErr
          ? "border-red-200/90 bg-red-50/90 text-red-900 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-100"
          : "border-emerald-200/80 bg-emerald-50/80 text-emerald-950 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-50"
      }`}
    >
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide opacity-80">
        {isErr ? "실행 오류" : "실행 결과"}
      </p>
      <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words font-sans text-base leading-relaxed">
        {body || "(내용 없음)"}
      </pre>
    </div>
  );
}

export function McpToolCallCards({
  calls,
  showApprovalActions,
  isSending,
  onApprove,
  onReject,
}: Props) {
  return (
    <div className="space-y-4">
      {calls.map((t) => (
        <div
          key={t.id}
          className="overflow-hidden rounded-2xl border border-zinc-200/90 bg-gradient-to-b from-white to-zinc-50/80 shadow-md dark:border-zinc-600/80 dark:from-zinc-900 dark:to-zinc-950/90"
        >
          <div className="border-b border-zinc-100/90 px-4 py-3 dark:border-zinc-700/80">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-violet-100 px-3 py-1 text-sm font-semibold text-violet-800 dark:bg-violet-950/80 dark:text-violet-200">
                {t.mcpToolName}
              </span>
              {t.serverName ? (
                <span className="text-sm text-zinc-500 dark:text-zinc-400">{t.serverName}</span>
              ) : (
                <span className="font-mono text-sm text-zinc-400">{t.serverId.slice(0, 8)}…</span>
              )}
            </div>
          </div>

          <div className="px-4 py-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-500">
              입력 인자
            </p>
            <div className="rounded-xl bg-zinc-100/80 px-3 py-3 dark:bg-zinc-800/60">
              <ArgsPreview args={t.args} />
            </div>

            <ResultBubble record={t} />
          </div>
        </div>
      ))}

      {showApprovalActions ? (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onApprove}
            disabled={isSending}
            className="rounded-xl bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50 dark:bg-violet-500 dark:hover:bg-violet-600"
          >
            승인하고 실행
          </button>
          <button
            type="button"
            onClick={onReject}
            disabled={isSending}
            className="rounded-xl border border-zinc-300 px-6 py-2.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            거부
          </button>
        </div>
      ) : null}
    </div>
  );
}
