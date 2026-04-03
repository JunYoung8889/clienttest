# App API Routes AGENTS

## Module Context

- 이 폴더는 Next.js App Router의 Route Handler만 둔다. 각 세그먼트는 `route.ts` 파일로 HTTP 메서드를 내보낸다.
- 공유 타입과 클라이언트용 fetch 래퍼는 루트 `api/` 폴더 규칙을 따른다.

## Tech Stack & Constraints

- `GET`, `POST` 등은 `export async function GET(request: Request)` 형태로 정의한다.
- 스트리밍이 필요하면 `Response`와 ReadableStream 또는 프레임워크 권장 패턴을 사용한다.
- 비밀과 서버 전용 로직은 이 레이어에만 둔다.

## Implementation Patterns

- 경로는 URL 구조와 동일하게 `app/api/<...>/route.ts`에 맞춘다.
- 입력 검증은 가능한 한 요청 본문과 쿼리를 명시적으로 타입하고 검사한다.
- 에러 응답은 상태 코드와 일관된 JSON 본문 형식을 유지한다.

## Testing Strategy

- `pnpm dev`에서 해당 URL을 호출해 동작을 확인한다.
- 변경 후 `pnpm build`로 라우트 번들 오류가 없는지 확인한다.

## Local Golden Rules

### Do's

- CORS, 인증, 레이트 제한이 필요하면 이 레이어 또는 미들웨어와 조율한다.

### Don'ts

- 클라이언트에 노출되면 안 되는 키를 응답 본문에 넣지 않는다.
