"use client";

import {
  formatStorageBytes,
  getOriginStorageEstimate,
  LOCAL_STORAGE_APPROX_QUOTA_BYTES,
  measureLocalStorageBytes,
  type LocalStorageMeasure,
  type OriginStorageEstimate,
} from "@/lib/local-storage-usage";
import { useEffect, useState } from "react";

type Props = {
  /** 저장소가 바뀔 때마다 전달해 재측정 (예: 채팅 state) */
  revision: unknown;
  /** 주 저장소가 Supabase일 때 표시 문구 */
  syncTarget?: "local" | "supabase";
};

export function LocalStorageUsage({ revision, syncTarget = "local" }: Props) {
  /** 주기적 재측정(다른 탭·확장 등 변경 반영) */
  const [pollTick, setPollTick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setPollTick((n) => n + 1), 8000);
    return () => clearInterval(t);
  }, []);

  /**
   * SSR·첫 클라이언트 페인트는 동일(0)으로 두고, 마운트 후에만 localStorage를 읽는다.
   * (렌더에서 바로 measure하면 서버 0B vs 클라이언트 실측으로 hydration 불일치 발생)
   */
  const [ls, setLs] = useState<LocalStorageMeasure>(() => ({
    usedBytes: 0,
    keyCount: 0,
  }));

  useEffect(() => {
    // effect 본문에서 동기 setState는 eslint(react-hooks/set-state-in-effect) 대상이므로 마이크로태스크로 분리
    queueMicrotask(() => {
      setLs(measureLocalStorageBytes());
    });
  }, [revision, pollTick]);

  const [origin, setOrigin] = useState<OriginStorageEstimate | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getOriginStorageEstimate().then((o) => {
      if (!cancelled) setOrigin(o);
    });
    return () => {
      cancelled = true;
    };
  }, [revision, pollTick]);

  const approxPct = Math.min(
    100,
    (ls.usedBytes / LOCAL_STORAGE_APPROX_QUOTA_BYTES) * 100,
  );
  const originPct =
    origin && origin.quotaBytes > 0
      ? Math.min(100, (origin.usageBytes / origin.quotaBytes) * 100)
      : null;

  return (
    <div className="shrink-0 border-t border-zinc-100 px-2 py-2 dark:border-zinc-800">
      <p className="mb-1 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
        저장 공간
        {syncTarget === "supabase" ? (
          <span className="ml-1 text-emerald-600 dark:text-emerald-400">· 채팅은 Supabase</span>
        ) : null}
      </p>
      <div className="mb-1 flex items-baseline justify-between gap-1 text-[10px] text-zinc-600 dark:text-zinc-300">
        <span className="truncate" title="localStorage 키+값 UTF-8 합계">
          localStorage{" "}
          <strong className="text-zinc-800 dark:text-zinc-100">
            {formatStorageBytes(ls.usedBytes)}
          </strong>
        </span>
        <span className="shrink-0 text-zinc-400">키 {ls.keyCount}개</span>
      </div>
      <div
        className="mb-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700"
        role="progressbar"
        aria-valuenow={Math.round(approxPct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="localStorage 추정 사용 비율"
      >
        <div
          className="h-full rounded-full bg-emerald-500 transition-[width] duration-300 dark:bg-emerald-600"
          style={{ width: `${approxPct}%` }}
        />
      </div>
      <p className="text-[9px] leading-tight text-zinc-400 dark:text-zinc-500">
        상한 약 {formatStorageBytes(LOCAL_STORAGE_APPROX_QUOTA_BYTES)} 기준{" "}
        {approxPct.toFixed(0)}% (브라우저마다 다름)
      </p>
      {origin ? (
        <>
          <p className="mt-2 text-[9px] leading-tight text-zinc-400 dark:text-zinc-500">
            이 사이트 전체(캐시·DB 포함){" "}
            <strong className="text-zinc-500 dark:text-zinc-400">
              {formatStorageBytes(origin.usageBytes)}
            </strong>{" "}
            / {formatStorageBytes(origin.quotaBytes)}
          </p>
          {originPct != null ? (
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
              <div
                className="h-full rounded-full bg-sky-500/80 transition-[width] dark:bg-sky-600/90"
                style={{ width: `${originPct}%` }}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
