/** 브라우저 fetch / AbortError 등을 사용자용 문장으로 */
export function formatUserFacingError(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === "AbortError") {
      return "요청이 취소되었거나 시간이 초과되었습니다.";
    }
    const m = e.message;
    if (/failed to fetch|networkerror|load failed/i.test(m)) {
      return "네트워크 오류로 서버에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.";
    }
    return m;
  }
  return "알 수 없는 오류";
}
