/**
 * @google/genai ApiError.message는 실패 시 전체 응답 JSON 문자열인 경우가 많음.
 * 429 RESOURCE_EXHAUSTED 시 재시도 시간·쿼터 정보를 뽑아 사용자용 문구로 변환.
 */
import "server-only";

import { ApiError } from "@google/genai";
import { NextResponse } from "next/server";

export type ParsedGeminiHttpError = {
  /** 원문 error.message (영문) */
  innerMessage: string;
  retryAfterSeconds: number | null;
  model?: string;
  quotaPerDay?: number;
};

/** ApiError.message(JSON 문자열)에서 Google 표준 error 객체 추출 */
export function parseGeminiApiErrorMessage(message: string): ParsedGeminiHttpError | null {
  try {
    const root = JSON.parse(message) as {
      error?: { message?: string; details?: unknown[] };
    };
    const e = root.error;
    if (!e?.message) return null;

    const innerMessage = e.message;
    const retryMatch = innerMessage.match(/Please retry in ([\d.]+)s/i);
    const retryAfterSeconds = retryMatch
      ? Math.max(1, Math.ceil(parseFloat(retryMatch[1])))
      : null;

    let model: string | undefined;
    let quotaPerDay: number | undefined;

    for (const d of e.details ?? []) {
      if (!d || typeof d !== "object") continue;
      const o = d as Record<string, unknown>;
      if (!String(o["@type"] ?? "").includes("QuotaFailure")) continue;
      const violations = o.violations;
      if (!Array.isArray(violations) || violations.length === 0) continue;
      const v = violations[0] as Record<string, unknown>;
      const qd = v?.quotaDimensions as Record<string, string> | undefined;
      if (qd?.model) model = qd.model;
      const qv = v?.quotaValue;
      if (typeof qv === "string") quotaPerDay = parseInt(qv, 10);
      else if (typeof qv === "number") quotaPerDay = qv;
    }

    return { innerMessage, retryAfterSeconds, model, quotaPerDay };
  } catch {
    return null;
  }
}

function formatQuotaMessageKo(p: ParsedGeminiHttpError): string {
  const parts: string[] = [];
  parts.push(
    "Gemini API 요청 한도에 도달했습니다(무료 티어 일·분 제한 등).",
  );
  if (p.model != null && p.quotaPerDay != null) {
    parts.push(
      `현재 모델(${p.model})은 무료 티어에서 모델당 일일 약 ${p.quotaPerDay}회 제한이 적용될 수 있습니다.`,
    );
  }
  if (p.retryAfterSeconds != null) {
    parts.push(`약 ${p.retryAfterSeconds}초 후에 다시 시도해 보세요.`);
  }
  parts.push(
    "한도 및 요금제: https://ai.google.dev/gemini-api/docs/rate-limits",
  );
  return parts.join(" ");
}

function shortApiMessageForDisplay(rawMessage: string): string {
  const parsed = parseGeminiApiErrorMessage(rawMessage);
  if (parsed?.innerMessage) {
    const line = parsed.innerMessage.split("\n")[0];
    return line.length > 320 ? `${line.slice(0, 317)}…` : line;
  }
  return rawMessage.length > 320 ? `${rawMessage.slice(0, 317)}…` : rawMessage;
}

/**
 * /api/chat 등에서 Gemini 오류를 일관된 JSON으로 반환
 */
export function handleGeminiError(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    const parsed =
      typeof err.message === "string" ? parseGeminiApiErrorMessage(err.message) : null;

    if (err.status === 429) {
      const errorText = parsed
        ? formatQuotaMessageKo(parsed)
        : "Gemini API 요청 한도를 초과했습니다. 잠시 후 다시 시도하세요.";
      return NextResponse.json(
        {
          error: errorText,
          code: "GEMINI_QUOTA",
          ...(parsed?.retryAfterSeconds != null
            ? { retryAfterSeconds: parsed.retryAfterSeconds }
            : {}),
        },
        { status: 429 },
      );
    }

    const status = err.status >= 400 && err.status < 600 ? err.status : 502;
    return NextResponse.json(
      {
        error: shortApiMessageForDisplay(err.message) || "Gemini API 오류",
        code: "GEMINI_API",
      },
      { status },
    );
  }

  return NextResponse.json(
    { error: err instanceof Error ? err.message : "알 수 없는 오류", code: "UNKNOWN" },
    { status: 502 },
  );
}
