/** 브라우저마다 다르지만 localStorage는 대략 5MB 전후가 흔한 상한(추정) */
export const LOCAL_STORAGE_APPROX_QUOTA_BYTES = 5 * 1024 * 1024;

export type LocalStorageMeasure = {
  /** UTF-8 기준 키+값 합계 바이트 */
  usedBytes: number;
  keyCount: number;
};

/**
 * 현재 origin의 localStorage에 저장된 데이터 크기를 추정한다.
 * (키·값 문자열을 UTF-8로 인코딩한 길이 합)
 */
export function measureLocalStorageBytes(): LocalStorageMeasure {
  if (typeof window === "undefined") {
    return { usedBytes: 0, keyCount: 0 };
  }
  const enc = new TextEncoder();
  let usedBytes = 0;
  const keyCount = localStorage.length;
  for (let i = 0; i < keyCount; i++) {
    const k = localStorage.key(i);
    if (k == null) continue;
    const v = localStorage.getItem(k) ?? "";
    usedBytes += enc.encode(k).length + enc.encode(v).length;
  }
  return { usedBytes, keyCount };
}

export function formatStorageBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type OriginStorageEstimate = {
  usageBytes: number;
  quotaBytes: number;
};

/** IndexedDB·Cache 등 포함한 출처 전체 저장소 (localStorage만이 아님) */
export async function getOriginStorageEstimate(): Promise<OriginStorageEstimate | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const e = await navigator.storage.estimate();
    return {
      usageBytes: e.usage ?? 0,
      quotaBytes: e.quota ?? 0,
    };
  } catch {
    return null;
  }
}
