"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type StorageMode = "supabase" | "local";

export type SupabaseContextValue = {
  /** 익명 로그인 성공 시에만 DB 사용; 실패·환경변수 없음 시 null 가능 */
  supabase: SupabaseClient<Database> | null;
  /** supabase: RLS 세션으로 DB 동기화 · local: 브라우저 localStorage만 */
  storageMode: StorageMode;
  authReady: boolean;
  /** 막지 않고 상단 배너 등으로만 표시 */
  authWarning: string | null;
};

const SupabaseContext = createContext<SupabaseContextValue | null>(null);

export function SupabaseProvider({ children }: { children: React.ReactNode }) {
  const [supabase, setSupabase] = useState<SupabaseClient<Database> | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode>("supabase");
  const [authReady, setAuthReady] = useState(false);
  const [authWarning, setAuthWarning] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    let client: SupabaseClient<Database>;
    try {
      client = getSupabaseBrowserClient();
    } catch {
      queueMicrotask(() => {
        if (!cancelled) {
          setStorageMode("local");
          setAuthWarning(
            "NEXT_PUBLIC_SUPABASE_URL / ANON_KEY가 없어 브라우저(localStorage)에만 저장합니다.",
          );
          setAuthReady(true);
        }
      });
      return;
    }

    queueMicrotask(() => {
      if (!cancelled) setSupabase(client);
    });

    void (async () => {
      try {
        const {
          data: { session },
        } = await client.auth.getSession();
        if (session) {
          if (!cancelled) {
            setStorageMode("supabase");
            setAuthReady(true);
          }
          return;
        }
        const { error } = await client.auth.signInAnonymously();
        if (error) {
          if (!cancelled) {
            setStorageMode("local");
            setAuthWarning(
              "익명 로그인을 사용할 수 없습니다. Supabase → Authentication → Providers → Anonymous를 켜면 DB에 동기화됩니다. 지금은 이 브라우저에만 저장됩니다.",
            );
            setAuthReady(true);
          }
          return;
        }
        if (!cancelled) {
          setStorageMode("supabase");
          setAuthReady(true);
        }
      } catch (e) {
        if (!cancelled) {
          setStorageMode("local");
          setAuthWarning(
            e instanceof Error
              ? `${e.message} (로컬 저장만 사용합니다.)`
              : "인증 초기화에 실패했습니다. 로컬 저장만 사용합니다.",
          );
          setAuthReady(true);
        }
      }
    })();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      if (!cancelled && session) {
        setStorageMode("supabase");
        setAuthReady(true);
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo(
    (): SupabaseContextValue => ({
      supabase,
      storageMode,
      authReady,
      authWarning,
    }),
    [supabase, storageMode, authReady, authWarning],
  );

  if (!authReady) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <p className="text-sm text-zinc-500">준비 중…</p>
      </div>
    );
  }

  return (
    <SupabaseContext.Provider value={value}>{children}</SupabaseContext.Provider>
  );
}

export function useSupabase(): SupabaseContextValue {
  const ctx = useContext(SupabaseContext);
  if (!ctx) {
    throw new Error("useSupabase는 SupabaseProvider 안에서만 사용하세요.");
  }
  return ctx;
}
