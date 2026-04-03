/**
 * MCP 관련 비동기 작업 공통 타임아웃 (서버 전용)
 */
import "server-only";

/** 단일 도구 호출 상한 (느린 파일시스템 등 대비) */
export const MCP_CALL_TOOL_TIMEOUT_MS = 120_000;
/** stdio/HTTP 연결·핸드셰이크 상한 */
export const MCP_CONNECT_TIMEOUT_MS = 45_000;

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let id: ReturnType<typeof setTimeout>;
  return new Promise<T>((resolve, reject) => {
    id = setTimeout(
      () =>
        reject(
          new Error(`${label} 시간 초과 (${Math.round(ms / 1000)}초). 서버 상태나 네트워크를 확인하세요.`),
        ),
      ms,
    );
    promise.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e) => {
        clearTimeout(id);
        reject(e);
      },
    );
  });
}
