# LinkGraph 진행 상황

기준: `plan.md`의 목표 디렉터리 구조와 4단계 로드맵을 `linkgraph/` 현재 파일 및 코드와 대조했다. 이 문서는 코드 존재 여부와 확인 가능한 동작을 구분하며, 외부 MongoDB Atlas 인덱스 구성이나 실행 검증을 하지 않은 항목은 완료로 간주하지 않는다.

## 요약

- 기반 설정과 주요 서비스 파일은 구현되어 있으며 TypeScript 빌드가 통과했다.
- `npm start`로 서버 기동과 MongoDB Atlas 연결을 확인했다(2026-12-10, `PORT=8080`). 임베딩 큐(`PENDING` → `COMPLETED`, 768차원, L2 norm 1)와 중복 URL 409도 실제 호출로 확인했다.
- Atlas `vector_index`·`text_index` 생성과 검색 동작은 아직 확인하지 않았다.
- 핵심 검색은 현재 벡터 검색만 제공하며 계획한 전문 검색과 RRF 결합은 없다.
- REST API는 제한된 CRUD/수집/복구/검색을 제공하지만 계획한 동기화, 상태 조회, bulk import 라우트는 없다.
- EJS 화면, 뷰 컨트롤러/라우트, `public/` 자산은 아직 없다. 현재 `apps/FE`는 별도 React/Vite 앱이다.
- 계획의 단위·통합 검증은 수행되지 않았다. MongoDB Atlas 인덱스도 코드/문서로 확인되지 않는다.

## 단계별 상태

### Phase 1 — 기반 인프라 및 데이터 계층: 부분 완료

- [x] TypeScript 설정 및 `dev`/`build`/`start` 스크립트가 `linkgraph/package.json`과 `tsconfig.json`에 존재한다.
- [x] 환경변수 Zod 검증, MongoDB 연결 함수, Winston 파일 로거, Mongoose Bookmark/IsolatedBookmark 모델, 요청 로거 및 오류 처리기가 있다.
- [ ] 계획한 `vector_index`(768차원 Cosine)와 `text_index` Atlas 인덱스 생성/검증 근거가 없다.
- [ ] 로거 콘솔 전파 차단·네임스페이스 파일 분리 동작 검증이 기록되어 있지 않다.
- [x] 의존성 설치와 TypeScript 빌드가 통과했다.
- [x] 유효한 `.env`로 `npm start` 및 MongoDB 연결(`MongoDB connected` 로그)을 확인했다. 필수 키가 없으면 환경변수 검증 단계에서 기동이 중단된다.

### Phase 2 — 수집·검증·임베딩: 부분 완료

- [x] `contentValidator.ts`에 404/WAF/CSR, 150자 기준, 특수문자 비율 검증이 구현되어 있다.
- [x] `scraperService.ts`에 fetch + Readability 추출기가 있다.
- [x] `embeddingService.ts`에 Gemini 임베딩, 768차원 확인 및 L2 정규화가 있다. 실제 호출로 768차원, L2 norm 0.9999999999999999를 확인했다.
- [ ] `taskQueue.ts`에 직렬 Promise 큐, 간격 제한, 지수형 재시도 및 시작 시 대기 상태 복구가 있다. 단건 `PENDING` → `COMPLETED` 처리는 확인했으나, 원자적 작업 선점과 재기동 복구 검증은 남아 있다.
- [ ] Netscape HTML 및 브라우저 백업 JSON 북마크 트리 파서는 없다.
- [ ] `bulkImportService.ts`와 파일 일괄 가져오기 파이프라인은 없다.
- [ ] 계획된 콘텐츠 검증 테스트와 재기동 복구 검증은 수행 기록이 없다.
- [ ] 큐 작업 상태에 `PROCESSING`을 표시하는 처리는 확인되지 않는다(복구 조회에는 해당 상태가 포함됨).

### Phase 3 — 검색·그래프·API: 부분 완료

- [x] `graphService.ts`에 쌍별 내적 기반 임계값 엣지 생성 함수가 있다.
- [x] `apiRoutes.ts`에 목록/상세/삭제, 생성, URL 수집, 격리 자산 복구, 검색 라우트가 있다.
- [ ] 계획한 Atlas `$vectorSearch` + `$search` 후보군과 커스텀 RRF 융합이 없다. 현재 검색은 벡터 후보 결과만 반환한다.
- [ ] 동기화 및 인덱싱 상태 조회 API는 없다.
- [ ] 그래프 함수가 API/화면에 연결되지 않았으며 Float64Array 정규화 행렬 구현도 확인되지 않는다.
- [ ] 목록 수정(PUT/PATCH) 라우트와 bulk import 라우트가 없다.
- [x] 중복 URL은 unique 인덱스 위반(코드 11000)을 `errorHandler`가 409로 변환한다. `POST /api/bookmarks`와 `/api/bookmarks/ingest`에서 409를 확인했다.
- [ ] 격리 복구 라우트(`PUT /api/bookmarks/recover/:isolatedId`)의 중복 URL 409와 실패 시 격리 항목 유지는 확인하지 않았다.

### Phase 4 — EJS 및 예외 시나리오: 미완료

- [ ] `views/`, `viewController.ts`, `viewRoutes.ts`, `public/`이 없다. EJS SSR은 연결되어 있지 않다.
- [ ] 목록/상세/등록·수정/그래프/가져오기 화면이 없다.
- [ ] 계획한 중복 등록, 격리 복구, 검색 폴백, 대용량 가져오기 통합 검증이 수행되지 않았다.

## 코드 검토 결과 (2026-12-08, `dev` 브랜치)

### 즉시 수정 필요

- [x] `package.json`에 `"type": "module"`을 추가해 top-level await 관련 빌드 오류를 해결했다.
- [x] `taskQueue.ts`의 `.catch` 콜백 반환 타입 오류를 수정했다.
- [ ] 큐 작업을 `PENDING → PROCESSING`으로 원자적으로 선점하고, 만료된 `PROCESSING` 작업만 재복구하도록 한다.
- [x] `/api/bookmarks/ingest`에서 중복 확인과 DB 저장을 `try` 밖으로 분리해, 중복 URL이 격리 저장(202)이 아닌 409로 처리된다.
- [x] 중복 URL 응답을 `409 Conflict`로 확정하고 `errorHandler.ts`에 반영했다.
- [ ] `contentValidator.ts`가 정상 글을 차단한다. "자바스크립트 클로저 설명", "Robot Operating System 입문", "Cloudflare Workers guide" 제목으로 재현했다.
- [ ] `searchService.ts`가 Atlas 오류를 빈 배열로 숨기고, 임베딩 장애는 폴백 없이 500이 된다.
- [ ] `embeddingStatus: 'COMPLETED'` 문서만 벡터 검색하도록 Atlas filter 정책을 확정한다.
- [ ] `scraperService.ts`가 localhost·내부망 주소 요청을 차단하지 않는다(SSRF).

### 문서 및 저장소 정리

- [x] `priority_2026-12-08_13_32.md`에서 모델에 없는 `isDeleted`, `tags` 필드를 제거했다.
- [x] 같은 문서의 URL 수집 시험 경로를 `/api/bookmarks/ingest`로 고쳤다.
- [x] `apiRoutes.ts`에 라우트별 JSDoc 주석을 추가했다.
- [ ] `POST /api/bookmarks`는 원본 본문을 저장하고 복구 라우트는 검증된 본문(`valid.value`)을 저장한다. 동작을 통일한다.
- [ ] 저장소에 커밋된 `lazygit`, `lazygit.tar.gz`(약 28MB)를 제거한다.

## 연동 검증 기록 (2026-12-10)

| 항목 | 결과 |
| :--- | :--- |
| `npm run build` | 통과 |
| `npm start` + MongoDB 연결 | 통과 (`PORT=8080`; 3000번은 다른 서버가 응답해 변경) |
| `POST /api/bookmarks` | 202, `PENDING` |
| 임베딩 큐 | `COMPLETED`, 768차원, L2 norm 0.9999999999999999 |
| 같은 URL 재등록 (`/api/bookmarks`) | 409 `Duplicate URL` |
| 같은 URL 수집 (`/api/bookmarks/ingest`) | 409 `Duplicate URL` |
| 복구 라우트 중복 409 | 미확인 |
| `vector_index` 생성, `GET /api/search` | 미확인 |

## 다음 작업 권장 순서

1. Atlas `vector_index`를 생성하고 `GET /api/search`로 벡터 검색을 검증한다. 검색 오류를 로그에 남기도록 `.catch(() => [])`를 수정한다.
2. 검증기 오탐을 수정한다.
3. `text_index`를 생성하고 RRF 및 외부 임베딩 장애 시 키워드 폴백을 구현한다.
4. EJS 최소 화면(목록·상세·등록)을 연결한다.
5. 큐 원자적 선점(`PROCESSING`), SSRF 차단, 복구 라우트 409 검증을 진행한다.
6. bulk import, 동기화 API, 그래프 고도화는 MVP 안정화 후 진행한다.
7. 계획에 명시된 단위·통합 시나리오를 검증하고 결과를 갱신한다.

## 참고 파일

- 계획: `plan.md`
- 구현: `linkgraph/src/` 및 `linkgraph/package.json`
- 별도 프론트엔드: `apps/FE/` (React/Vite)
