"use client";

import type { McpStatusResponse } from "@/lib/mcp-api-types";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type McpConnectionContextValue = {
  /** 서버 API에서 내려준 연결 중인 세션만 포함 */
  snapshot: McpStatusResponse | null;
  loading: boolean;
  refresh: () => Promise<void>;
};

const McpConnectionContext = createContext<McpConnectionContextValue | null>(null);

export function McpConnectionProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = useState<McpStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/mcp/status");
      if (!res.ok) return;
      const data = (await res.json()) as McpStatusResponse;
      setSnapshot(data);
    } catch {
      /* 네트워크 오류는 조용히 무시 */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 2800);
    return () => clearInterval(t);
  }, [refresh]);

  const value = useMemo(
    () => ({ snapshot, loading, refresh }),
    [snapshot, loading, refresh],
  );

  return (
    <McpConnectionContext.Provider value={value}>{children}</McpConnectionContext.Provider>
  );
}

export function useMcpConnection(): McpConnectionContextValue {
  const ctx = useContext(McpConnectionContext);
  if (!ctx) {
    throw new Error("useMcpConnection은 McpConnectionProvider 안에서만 사용하세요.");
  }
  return ctx;
}

/** Provider 없이 쓸 때(테스트 등)를 위한 안전 래퍼 */
export function useMcpConnectionOptional(): McpConnectionContextValue | null {
  return useContext(McpConnectionContext);
}
