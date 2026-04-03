# API AGENTS

## Module Context

- 이 폴더는 HTTP 엔드포인트 구현이 아니라, API와 관련된 공유 코드를 둔다.
- 예: 요청/응답 타입, 클라이언트에서 호출하는 fetch 래퍼, 에러 코드 매핑, OpenAPI에서 생성한 타입 등.
- Next.js App Router의 Route Handler는 **`app/api`** 아래에 `route.ts`로 둔다. 엔드포인트 구현 작업 시에는 [`../app/api/AGENTS.md`](../app/api/AGENTS.md) 규칙을 따른다.

## Tech Stack & Constraints

- 서버 전용 코드는 `import "server-only"` 패턴이나 `app/api` 내부에만 둔다.
- 비밀 키는 `process.env`에서만 읽고, 클라이언트 번들에 포함되는 모듈에 서버 비밀을 넣지 않는다.
- 외부 HTTP 호출은 가능하면 단일 래퍼를 통해 타임아웃과 에러 형식을 통일한다.

## Implementation Patterns

- 타입은 `api/types.ts` 또는 도메인별 `api/<domain>/types.ts`로 나눈다.
- fetch 래퍼는 base URL, 헤더, JSON 파싱 실패 처리를 한곳에서 한다.
- Route Handler를 추가할 때는 `app/api/<segment>/route.ts`에 두고, 이 폴더에서는 해당 핸들러가 쓰는 공유 타입만 맞춘다.

## Testing Strategy

- 순수 함수와 매퍼는 단위 테스트로 분리하기 쉽게 작성한다.
- Route Handler는 통합 테스트 또는 수동으로 `pnpm dev`에서 호출해 검증한다.

## Local Golden Rules

### Do's

- 클라이언트와 서버가 공유하는 타입만 이 폴더에 두고, 서버 전용 비밀은 `app/api` 또는 서버 모듈에 둔다.

### Don'ts

- 이 폴더에 Next.js `route.ts`를 두어 라우팅 규약을 깨지 않는다. 엔드포인트는 항상 `app/api` 아래에 둔다.
- API 키를 문자열 리터럴로 남기지 않는다.
