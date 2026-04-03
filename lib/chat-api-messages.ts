import type { ChatMessage } from "@/lib/chat-storage";

/**
 * Gemini /api/chat용 메시지 배열.
 * MCP 도구 카드만 있고 본문이 비어 있는 어시스턴트 말풍선은 빈 문자열로 전달되면
 * 모델이 이전 턴을 제대로 이어가지 못하고 같은 도구를 반복 제안하는 경우가 있어
 * 짧은 한국어 설명으로 대체한다.
 */
export function chatMessagesToApiPayload(
  messages: ChatMessage[],
): { role: "user" | "assistant"; content: string }[] {
  return messages.map((m) => {
    if (m.role === "user") {
      return { role: "user", content: m.content };
    }
    const raw = m.content ?? "";
    if (raw.trim().length > 0) {
      return { role: "assistant", content: raw };
    }
    if (m.mcpToolCalls?.length) {
      const names = m.mcpToolCalls.map((t) => t.mcpToolName).join(", ");
      const pending = m.mcpToolCalls.some((t) => t.status === "pending");
      const allRejected = m.mcpToolCalls.every((t) => t.status === "rejected");
      let note: string;
      if (pending) {
        note = "아래 MCP 도구 실행을 사용자 승인 대기 중";
      } else if (allRejected) {
        note = "MCP 도구 실행이 사용자에 의해 거부됨";
      } else {
        note = "MCP 도구 실행이 완료됨";
      }
      return {
        role: "assistant",
        content: `[${note}: ${names}]`,
      };
    }
    return { role: "assistant", content: "(이전 어시스턴트 응답 없음)" };
  });
}
