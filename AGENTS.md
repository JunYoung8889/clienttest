# Clienttest AGENTS

## Project Context & Operations

- 비즈니스 목표: Next.js App Router 기반의 단순한 웹 앱을 빠르게 구현하고, 기본 품질 기준을 유지한 채 점진적으로 기능을 확장한다.
- 현재 상태: `create-next-app` 기반 초기 템플릿이며 핵심 화면은 `app/page.tsx`, 전역 레이아웃은 `app/layout.tsx`, 전역 스타일은 `app/globals.css`에 있다.
- Tech Stack: `Next.js 16`, `React 19`, `TypeScript 5`, `Tailwind CSS 4`, ESLint.
- 패키지 매니저: 루트의 `pnpm-lock.yaml` 기준으로 `pnpm`을 기본 사용한다.

### Operational Commands

- 의존성 설치: `pnpm install`
- 개발 서버 실행: `pnpm dev`
- 프로덕션 빌드: `pnpm build`
- 빌드 결과 실행: `pnpm start`
- 린트 검사: `pnpm lint`
- 타입 검사: `pnpm exec tsc --noEmit`
- 테스트: 현재 전용 테스트 스크립트가 없다. 테스트 도입 전에는 `pnpm lint`와 `pnpm build`를 기본 검증 절차로 사용한다.

## Golden Rules

### Immutable

- `node_modules`, `.next` 산출물은 수정하지 않는다.
- 비밀값은 코드에 하드코딩하지 않고 환경 변수로만 관리한다.
- 사용자 요청 없이 아키텍처를 과도하게 확장하지 않는다.
- 모든 `AGENTS.md`는 500라인 미만으로 유지한다.

### Do's

- 변경 전 현재 폴더의 책임과 의존 경계를 먼저 확인한다.
- `app` 내부에서는 App Router 규약인 `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `route.ts` 네이밍을 따른다.
- 스타일링은 우선 Tailwind 유틸리티와 `app/globals.css` 토큰을 재사용한다.
- 코드가 커지면 작은 컴포넌트와 유틸로 분리해 파일 길이를 관리한다.
- 검증이 필요한 변경 후에는 최소 `pnpm lint`를 실행하고, 라우팅이나 빌드 영향이 있으면 `pnpm build`도 확인한다.

### Don'ts

- 아직 없는 테스트 도구나 상태 관리 라이브러리를 당연한 전제로 사용하지 않는다.
- 단순 정적 UI에 불필요한 `use client`를 추가하지 않는다.
- 템플릿 문구를 남겨 둔 채 기능 완성으로 간주하지 않는다.
- 전역 스타일에 페이지 전용 규칙을 무분별하게 누적하지 않는다.

## Standards & References

- 코딩 컨벤션: TypeScript `strict` 모드를 전제로 하고, Next.js 기본 ESLint 규칙을 따른다.
- 임포트: 프로젝트 내부 경로는 가능하면 `@/*` 별칭을 우선 사용한다.
- 컴포넌트 설계: 서버 컴포넌트를 기본값으로 두고, 브라우저 API나 상호작용이 필요할 때만 클라이언트 컴포넌트로 전환한다.
- 스타일 기준: 공통 토큰은 `app/globals.css`에 두고, 화면 구조는 각 페이지/컴포넌트의 Tailwind 클래스에서 해결한다.
- Git 전략: 작은 단위로 커밋하고, 커밋 메시지는 `feat:`, `fix:`, `refactor:`, `docs:`, `chore:` 같은 Conventional Commits 스타일을 권장한다.
- Maintenance Policy: 코드 구조, 스크립트, 기술 스택이 규칙과 어긋나면 구현보다 먼저 또는 함께 `AGENTS.md` 갱신을 제안한다.
- `CLAUDE.md`는 여러 `AGENTS.md`를 한꺼번에 불러오도록 구성할 수 있다. 하위 `AGENTS.md`를 새로 만들거나 이름을 바꾸면 루트 Context Map과 `CLAUDE.md`의 `@` 목록을 같이 맞춘다.

## Context Map

- **[App Router 화면 및 레이아웃 수정](./app/AGENTS.md)** — `app/page.tsx`, `app/layout.tsx`, `app/globals.css`와 같은 앱 셸 및 라우트 작업 시.
- **[재사용 UI 컴포넌트](./components/AGENTS.md)** — `components` 아래 공통 UI 작성 및 분리 시.
- **[커스텀 훅](./hooks/AGENTS.md)** — `hooks` 아래 클라이언트 전용 훅 작성 시.
- **[API 공유 코드 (타입·클라이언트 래퍼)](./api/AGENTS.md)** — 엔드포인트 밖에서 타입과 fetch 유틸을 정리할 때.
- **[Route Handler (HTTP 엔드포인트)](./app/api/AGENTS.md)** — `app/api/.../route.ts` 서버 핸들러 작성 시.
- **[루트 설정 및 도구 체인](./AGENTS.md)** — `package.json`, `tsconfig.json`, `eslint.config.mjs`, `next.config.ts` 등 프로젝트 전역 설정을 수정할 때.
- **[정적 에셋 사용](./app/AGENTS.md)** — `public` 자산을 페이지에 연결하거나 교체할 때도 `app` 규칙을 따른다.