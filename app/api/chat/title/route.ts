import { GoogleGenAI } from "@google/genai";
import { handleGeminiError } from "@/lib/gemini-error-parse";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const MODEL_ID = "gemini-2.5-flash-lite";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

/** 목록 표시용으로 최근 메시지 일부만 사용 (토큰 절약) */
function trimForTitle(messages: ChatMessage[], maxMessages = 16): ChatMessage[] {
  if (messages.length <= maxMessages) return messages;
  return messages.slice(-maxMessages);
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY가 설정되어 있지 않습니다." },
      { status: 500 },
    );
  }

  let body: { messages?: ChatMessage[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 본문입니다." }, { status: 400 });
  }

  const raw = body.messages;
  if (!Array.isArray(raw) || raw.length === 0) {
    return NextResponse.json({ error: "messages 배열이 필요합니다." }, { status: 400 });
  }

  const messages = trimForTitle(
    raw.filter(
      (m): m is ChatMessage =>
        (m.role === "user" || m.role === "assistant") && typeof m.content === "string",
    ),
  );

  if (messages.length === 0) {
    return NextResponse.json({ error: "유효한 메시지가 없습니다." }, { status: 400 });
  }

  const transcript = messages
    .map((m) => {
      const who = m.role === "user" ? "사용자" : "어시스턴트";
      return `${who}: ${m.content}`;
    })
    .join("\n\n");

  const prompt = `아래 대화의 핵심 주제를 한국어로 짧게 요약한 제목을 한 줄만 출력하라.

규칙:
- 40자 이내, 따옴표·불필요한 문장부호 없음
- "대화" "채팅" 같은 단어는 쓰지 말 것
- 명사구 위주 (예: 리액트 useEffect 클린업 질문)
- 출력은 제목 텍스트만, 다른 설명 금지

--- 대화 ---
${transcript}`;

  const ai = new GoogleGenAI({ apiKey });

  try {
    const response = await ai.models.generateContent({
      model: MODEL_ID,
      contents: prompt,
      config: {
        maxOutputTokens: 96,
        temperature: 0.25,
      },
    });

    let title = (response.text ?? "").trim();
    title = title.replace(/^["'「『\s]+|["'」』\s.]+$/g, "").trim();
    title = title.replace(/\s+/g, " ");
    if (title.length > 42) title = `${title.slice(0, 39)}…`;

    if (!title) {
      return NextResponse.json({ error: "제목을 생성하지 못했습니다." }, { status: 422 });
    }

    return NextResponse.json({ title });
  } catch (err) {
    return handleGeminiError(err);
  }
}
