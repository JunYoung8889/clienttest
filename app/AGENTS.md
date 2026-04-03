# App Router AGENTS

## Module Context

- 이 폴더는 사용자에게 보이는 화면, 루트 레이아웃, 전역 스타일을 담당하는 Next.js App Router 진입점이다.
- 현재 주요 파일은 `page.tsx`, `layout.tsx`, `globals.css`이며, HTTP 엔드포인트는 `app/api`의 Route Handler 규칙을 따른다. 세부는 [`app/api/AGENTS.md`](./api/AGENTS.md)를 참고한다.
- 이 영역의 변경은 렌더링 방식, SEO 메타데이터, 스타일 일관성에 직접 영향을 준다.

## Tech Stack & Constraints

- 기본 렌더링 모델은 React Server Components다.
- 상호작용, 브라우저 API, 이벤트 핸들러가 필요한 경우에만 파일 상단에 `"use client"`를 선언한다.
- 스타일링은 Tailwind CSS 4와 `globals.css`의 CSS 변수 기반 토큰을 사용한다.
- 이미지 렌더링은 가능하면 `next/image`를 우선 사용한다.
- 폰트와 메타데이터는 `layout.tsx` 또는 라우트 세그먼트 단위 레이아웃에서 관리한다.

## Implementation Patterns

- 새로운 페이지는 `app/<segment>/page.tsx`에 추가한다.
- 공통 레이아웃은 `app/<segment>/layout.tsx` 또는 루트 `app/layout.tsx`에 둔다.
- 로딩과 에러 상태가 필요하면 해당 세그먼트에 `loading.tsx`, `error.tsx`를 추가한다.
- 재사용 가능한 UI가 2회 이상 보이면 `app` 밖의 별도 컴포넌트 폴더로 분리하는 방향을 먼저 검토한다.
- 페이지가 단순 조합만 담당하도록 유지하고, 복잡한 가공 로직은 유틸 함수로 분리한다.
- 페이지 전용 스타일은 우선 Tailwind 클래스에서 해결하고, 전역 영향이 필요한 경우에만 `globals.css`를 수정한다.

## Testing Strategy

- 현재 전용 테스트 러너가 없으므로 기본 검증은 `pnpm lint`와 `pnpm build`다.
- 메타데이터, 정적 렌더링, 라우팅 구조를 건드렸다면 `pnpm build`까지 확인한다.
- 복잡한 상호작용 UI나 포맷팅 로직이 새로 생기면 테스트 도구 도입 후 단위 테스트 또는 컴포넌트 테스트를 추가한다.

## Local Golden Rules

### Do's

- 서버 컴포넌트로 충분한 경우 클라이언트 컴포넌트로 바꾸지 않는다.
- 기본 템플릿 문구를 실제 제품 문구로 교체할 때는 접근성 텍스트와 메타데이터도 함께 맞춘다.
- `html`과 `body` 클래스는 전역 레이아웃 책임으로 유지한다.
- 다크 모드나 테마 관련 변경 시 CSS 변수와 실제 유틸리티 사용처를 함께 검토한다.

### Don'ts

- `globals.css`에 특정 페이지 전용 셀렉터를 계속 추가하지 않는다.
- 단순 링크인데 버튼처럼 과도한 인터랙션을 넣지 않는다.
- 이미지, 폰트, 메타데이터를 페이지마다 중복 선언하지 않는다.
- 아직 없는 API 구조를 가정해 클라이언트에서 직접 외부 요청을 보내지 않는다.
