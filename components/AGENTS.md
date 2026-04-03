# Components AGENTS

## Module Context

- 이 폴더는 페이지와 레이아웃에서 재사용하는 UI 조각을 둔다.
- `app`의 라우트 파일은 얇게 유지하고, 반복되는 마크업과 스타일은 여기로 올린다.
- 도메인에 묶인 큰 기능 묶음이 생기면 `components/<feature>/`처럼 하위로 나눈다.

## Tech Stack & Constraints

- TypeScript, React 19, Tailwind CSS 4를 기본으로 한다.
- 서버 컴포넌트가 기본이다. 이벤트, `useState`, 브라우저 전용 API가 필요할 때만 `"use client"`를 파일 최상단에 둔다.
- 스타일은 Tailwind 유틸과 `app/globals.css` 토큰을 맞춘다.
- 경로 별칭 `@/components/...` 임포트를 권장한다.

## Implementation Patterns

- 파일명은 `PascalCase.tsx`로 컴포넌트 하나당 한 파일을 원칙으로 한다.
- props는 명시적 타입을 두고, children이 있으면 `React.ReactNode`로 정의한다.
- 작은 합성 컴포넌트는 같은 파일에 두되, 200라인을 넘기면 분리를 검토한다.
- 접근성: 의미 있는 요소는 시맨틱 태그와 적절한 `aria-*`를 사용한다.

## Testing Strategy

- 테스트 러너 도입 전에는 `pnpm lint`로 타입과 규칙을 확인한다.
- 상호작용이 많은 컴포넌트는 도구 도입 후 단위/컴포넌트 테스트를 추가한다.

## Local Golden Rules

### Do's

- 페이지 전용이 아닌 재사용 가능한 UI만 둔다.
- 클라이언트 경계가 필요한 컴포넌트는 작은 단위로 쪼개 서버 트리를 넓게 유지한다.

### Don'ts

- 데이터 페칭과 라우팅 로직을 컴포넌트에 몰아넣지 않는다. 필요하면 상위 페이지나 서버 레이어로 올린다.
- 전역 상태나 환경 변수를 컴포넌트 깊숙이 숨기지 않는다.
