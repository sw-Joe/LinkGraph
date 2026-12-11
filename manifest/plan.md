# LinkGraph 백엔드 및 코어 엔진 리팩토링 계획서 (Python → Node.js/TypeScript)

## 1. 리팩토링 배경 및 목표

- **배경:** 기존 `IKG` 프로젝트의 로컬 단일 머신 기반 아키텍처(FastAPI + SQLite + FAISS + ONNX Runtime)를 클라우드 네이티브 웹 서비스(`Node.js/TypeScript + Express + MongoDB Atlas + Gemini API + EJS`)로 전환하여 기기 독립성, 다중 인덱스 검색 성능 및 웹 학부 프로젝트 평가 기준(MVC 구조, 직접 구현 알고리즘, 견고한 예외 처리)을 충족합니다.
- **핵심 목표:**
    1. 로컬 이중 저장소(SQLite + FAISS) 제거 및 MongoDB Atlas 단일 BSON 도큐먼트 기반 데이터 정합성 확보
    2. 무거운 헤드리스 브라우저(Playwright) 및 로컬 ONNX 모델 추론을 경량 HTTP 정제 스크래퍼(`Readability`) 및 Google Gemini API(`gemini-embedding-001`, 768차원)로 대체
    3. 기존 `content_validator.py`의 데이터 오염 방어 로직과 커스텀 하이브리드 검색(RRF)·코사인 유사도 그래프 연산을 TypeScript 서비스 계층으로 직접 이식
    4. REST JSON API와 EJS 서버 사이드 렌더링(SSR) 뷰가 동일 서비스 계층을 공유하는 확장형 MVC 구조 확립

---

## 2. 모듈별 마이그레이션 및 책임 재분배 매트릭스

| 기존 Python 모듈                                        | 기존 역할                                                  | 신규 TypeScript 모듈                                                                  | 전환 전략 및 핵심 변경 사항                                                                                                                   |
| :------------------------------------------------------ | :--------------------------------------------------------- | :------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| `be_api/app.py`                                         | FastAPI 라우팅, 미들웨어, 그래프 연산, SQLite 락 제어      | `src/app.ts`<br>`src/routes/`<br>`src/controllers/`<br>`src/services/graphService.ts` | Express 기반 MVC 구조로 분리. OS 스레드/DB 뮤텍스 제거. `Float64Array` 기반 코사인 유사도 행렬 연산 직접 구현                                 |
| `be_api/logger_config.py`                               | `be_api` 및 `ai_core` 로그 파일 격리 출력                  | `src/config/logger.ts`                                                                | `winston` 기반 네임스페이스별 로그 트랜스포트(`be_gateway.log`, `ai_core_runtime.log`) 분리 및 콘솔 전파 차단 유지                            |
| `be_api/schemas.py`                                     | Pydantic 요청/응답 DTO 검증                                | `src/schemas/bookmark.schema.ts`                                                      | `zod` 스키마를 통한 런타임 유효성 검증 및 정적 타입 추론 통합                                                                                 |
| `be_api/tasks.py`                                       | 백그라운드 직렬 임베딩 워커 및 상태 추적                   | `src/services/taskQueue.ts`                                                           | Promise 기반 FIFO 비동기 직렬 큐 구현. 외부 API Rate Limit(429) 대응 스로틀링 및 서버 재기동 시 미완료 작업 자동 복구 추가                    |
| `ai_core/config.py`                                     | `.env` 로드 및 로컬 파일 경로 폴백                         | `src/config/env.ts`                                                                   | 로컬 파일 시스템 경로 제거. `zod` 기반 필수 환경변수(`MONGODB_URI`, `GEMINI_API_KEY`) Fail-Fast 검증                                          |
| `ai_core/core/db_initializer.py`                        | SQLite WAL 모드 및 `bookmarks`, `bookmarks_isolated` DDL   | `src/models/Bookmark.ts`                                                              | Mongoose 스키마(`Bookmark`, `IsolatedBookmark`) 정의 및 유니크·복합 인덱스 선언                                                               |
| `ai_core/core/content_validator.py`                     | 404, WAF/Captcha, CSR 차단, 길이·노이즈 비율 휴리스틱 검증 | `src/services/contentValidator.ts`                                                    | 기존 검증 규칙 1:1 이식 및 `app.py`의 중복 길이 검증(100자 vs 150자) 데드 코드 통합                                                           |
| `ai_core/core/bookmark_scraper.py`                      | Playwright 싱글톤 스크래핑 및 JSON 트리 파싱               | `src/services/scraperService.ts`                                                      | `fetch` + `jsdom` + `@mozilla/readability` 경량 수집기로 전환. 브라우저 백업 JSON 및 표준 Netscape HTML 북마크 파서 통합                      |
| `ai_core/hybrid_search.py`                              | 인메모리 `BM25Okapi` 미러링 및 선형 결합 검색              | `src/services/searchService.ts`                                                       | MongoDB Atlas `$vectorSearch` 및 `$search` 후보군 추출 후 Node.js 커스텀 RRF($\sum \frac{1}{k+rank}$) 순위 융합 알고리즘 직접 구현            |
| `ai_core/bulk_importer.py`                              | CLI 기반 대용량 JSON 파싱·수집·배치 임베딩                 | `src/services/bulkImportService.ts`                                                   | 웹 업로드(`POST /api/bookmarks/import`) 엔드포인트와 연동. 동시성 제한 스크래핑(1단계) + 직렬 임베딩 큐 적재(2단계) 파이프라인 구축           |
| `ai_core/core/embedder.py`<br>`ai_core/core/indexer.py` | 로컬 BGE-M3 ONNX 추론 및 FAISS 디스크 인덱스               | `src/services/embeddingService.ts`<br>_(MongoDB Atlas Vector Search)_                 | **폐기 및 대체:** Google Gemini API(`gemini-embedding-001`, `outputDimensionality: 768`) 호출 + L2 정규화 직접 수행 및 Atlas 벡터 인덱스 활용 |

---

## 3. 식별된 기존 결함 수정 및 아키텍처 개선 계획

### 3.1. 격리 컬렉션 중복 URL 저장 예외(500 에러) 해결

- **기존 문제:** `bookmarks_isolated` 테이블의 `url` 컬럼에 `UNIQUE` 제약이 걸려 있으나, 수집 실패 시 실행되는 `INSERT` 구문에 예외 처리가 누락되어 동일 실패 URL 재요청 시 `500 Internal Server Error`가 발생함.
- **개선 방안:** `IsolatedBookmarkModel.findOneAndUpdate({ url }, { $set: { title, content, isolationReason, updatedAt: new Date() } }, { upsert: true })` 패턴을 적용하여 중복 실패 요청을 멱등(Idempotent)하게 갱신 처리합니다.

### 3.2. 본문 길이 임계값 이중 검증 통합

- **기존 문제:** `content_validator.py`에서는 150자 미만 본문을 차단(`ERR_TOO_SHORT_CONTENT`)하지만, `app.py`와 `bulk_importer.py`에서 검증 통과 후 100자 미만 여부를 재검사하는 중복 분기가 존재함.
- **개선 방안:** `contentValidator.ts` 내부의 최소 150자 기준으로 단일화하고 컨트롤러의 중복 조건문을 제거합니다.

### 3.3. 인메모리 큐 유실 방지 및 API Rate Limit 방어

- **기존 문제:** 로컬 ONNX 배치(`batch_size=100`) 방식을 클라우드 Gemini API에 그대로 적용할 경우 무료 티어 RPM 제한 초과(`429 Too Many Requests`)가 발생하며, 프로세스 재시작 시 대기 중인 큐 작업이 유실됨.
- **개선 방안:**
    1. `taskQueue.ts`에서 임베딩 API 호출 간 최소 지연 시간(Throttling) 및 지수 백오프(Exponential Backoff) 재시도 로직을 적용합니다.
    2. 작업 시작 시 `PENDING` 문서를 원자적으로 `PROCESSING`으로 선점하여 중복 큐 실행을 방지합니다.
    3. 서버 기동(`bootstrap`) 시 DB에서 `PENDING`, `FAILED` 및 만료된 `PROCESSING` 도큐먼트를 조회하여 큐에 재적재하는 복구 루틴을 실행합니다.

### 3.4. 스크래핑 경량화에 따른 SPA(CSR) 페이지 처리 전략

- **기존 문제:** Playwright 크롬 인스턴스 상주로 인한 메모리 부담 및 리소스 경합.
- **개선 방안:** `fetch` + `@mozilla/readability` 정적 파서를 기본으로 채택하여 서버 메모리 사용량을 최소화하고, 자바스크립트 렌더링이 필수적인 SPA 페이지(`ERR_JAVASCRIPT_REQUIRED`)는 기존 격리 파이프라인(`IsolatedBookmark`)으로 자동 분류한 뒤 `PUT /api/bookmarks/recover/:isolatedId`를 통해 사용자가 수동 보완할 수 있도록 유지합니다.
- 공개 배포 전에는 localhost, 사설망, 루프백, 링크 로컬 주소를 차단하고 리다이렉트 후 최종 URL과 DNS 해석 결과도 다시 검증합니다.

---

## 4. 목표 디렉토리 구조 (`linkgraph/`)

```text
linkgraph/
├── package.json
├── tsconfig.json
├── .env
├── log/                                # 런타임 격리 로그 출력 디렉토리
│   ├── be_gateway.log                  # HTTP 입출력 및 API 게이트웨이 로그
│   └── ai_core_runtime.log             # 스크래퍼·임베딩·검색 엔진 격리 로그
├── src/
│   ├── config/
│   │   ├── env.ts                      # Zod 기반 환경변수 검증 및 상수 관리
│   │   ├── db.ts                       # MongoDB Atlas 연결 및 재시도 설정
│   │   └── logger.ts                   # Winston 기반 네임스페이스 로그 격리 설정
│   ├── models/
│   │   └── Bookmark.ts                 # Bookmark 및 IsolatedBookmark Mongoose 모델
│   ├── schemas/
│   │   └── bookmark.schema.ts          # Zod 요청/응답 DTO 검증 스키마
│   ├── services/
│   │   ├── contentValidator.ts         # 본문 무결성 및 노이즈 휴리스틱 검증기
│   │   ├── scraperService.ts           # Readability 본문 추출기 및 HTML/JSON 북마크 파서
│   │   ├── embeddingService.ts         # Gemini API(768D) 호출, L2 정규화 및 폴백 처리
│   │   ├── searchService.ts            # Atlas 후보군 조회 + 커스텀 RRF 하이브리드 랭킹
│   │   ├── graphService.ts             # Float64Array 기반 코사인 유사도 토폴로지 연산
│   │   ├── taskQueue.ts                # 비동기 직렬 임베딩 큐 및 미완료 작업 복구기
│   │   └── bulkImportService.ts        # 다건 북마크 파일 일괄 수집·적재 오케스트레이터
│   ├── middlewares/
│   │   ├── ubiquitousLogger.ts         # HTTP 요청/응답 페이로드 및 지연 시간 추적 미들웨어
│   │   └── errorHandler.ts             # JSON API 및 EJS 뷰 통합 예외 처리 미들웨어
│   ├── controllers/
│   │   ├── apiController.ts            # REST JSON 엔드포인트(/api/*) 핸들러
│   │   └── viewController.ts           # EJS 서버 사이드 렌더링(/bookmarks/*) 핸들러
│   ├── routes/
│   │   ├── apiRoutes.ts                # /api/* 라우트 정의
│   │   └── viewRoutes.ts               # EJS 웹 페이지 라우트 정의
│   └── app.ts                          # Express 애플리케이션 초기화 및 서버 엔트리포인트
├── views/                              # EJS 서버 사이드 렌더링 템플릿
│   ├── partials/                       # 공통 헤더, 내비게이션, 푸터
│   ├── bookmarks/                      # 목록(index), 상세(detail), 등록/수정(form), 그래프(graph)
│   └── error.ejs                       # HTTP 상태 코드별 오류 안내 페이지
└── public/                             # 정적 CSS 및 클라이언트 그래프 캔버스 스크립트
```

---

## 5. 단계별 실행 로드맵 (4단계)

### Phase 1: 기반 인프라 및 데이터 계층 구축

- [x] TypeScript 프로젝트 초기화(`tsconfig.json`, `tsx` 개발 환경, 필수 패키지 설치) 및 빌드 성공
- [ ] `src/config/env.ts`, `src/config/db.ts`, `src/config/logger.ts` 구현 및 로그 격리 동작 검증 (구현·MongoDB 연결 확인, 로그 격리 검증은 미완료)
- [x] `src/models/Bookmark.ts` 스키마 구현 및 MongoDB Atlas 클러스터 내 `vector_index`(768차원, Cosine) 및 `text_index` 생성
- [x] `src/middlewares/ubiquitousLogger.ts` 및 `errorHandler.ts` 구현

### Phase 2: 수집·검증·임베딩 파이프라인 이식

- [ ] `src/services/contentValidator.ts` 포팅 및 단위 테스트(WAF, 404, 150자 미만, 특수문자 노이즈 케이스 검증)
- [ ] `src/services/scraperService.ts` 구현 (단건 URL Readability 정제 + HTML/JSON 북마크 트리 파싱)
- [x] `src/services/embeddingService.ts` 구현 (`gemini-embedding-001` 768차원 호출, `taskType` 분리, L2 정규화); 실제 API 호출 검증은 미완료
- [ ] `src/services/taskQueue.ts`(단건 `PENDING` → `COMPLETED` 확인, 선점·복구 검증 미완료) 및 `bulkImportService.ts` 구현 (직렬 큐 스로틀링 및 서버 재기동 시 미인덱싱 문서 복구 검증)

### Phase 3: 핵심 검색·그래프 엔진 및 API 라우트 완성

- [ ] `src/services/searchService.ts` 구현 (Atlas `$vectorSearch` + `$search` 후보군 추출 및 커스텀 RRF 순위 융합)
- [ ] `src/services/graphService.ts` 구현 (`Float64Array` 정규화 내적 행렬 및 임계값 기반 엣지 생성)
- [ ] `src/routes/apiRoutes.ts` 및 `apiController.ts` 연결 (CRUD, 격리 자산 복구, 동기화, 인덱싱 상태 조회 API 검증)

### Phase 4: EJS 프론트엔드 통합 및 예외 시나리오 검증

- [ ] `views/` EJS 템플릿(목록, 상세, 단건/일괄 등록, 그래프 시각화) 및 `viewController.ts` 연결
- [ ] 통합 테스트 수행: 중복 URL 등록(409), 격리 자산 복구(202), 외부 API 장애 시 키워드 검색 폴백, 대용량 HTML 일괄 가져오기 안정성 검증

---

## 6. 검토 반영 보완 계획 (2026-12-08)

### 6.1. 결함 수정

- [x] ESM 설정(`"type": "module"`)과 `taskQueue.ts` 타입 오류를 수정해 빌드를 통과시켰습니다.
- [x] 유효한 `MONGODB_URI`와 `GEMINI_API_KEY`로 `npm start` 및 MongoDB 연결을 확인했습니다(`PORT=8080`).
- [x] `/ingest`에서 수집·검증 실패와 DB 저장 예외를 분리하고, 중복 URL은 409로 응답합니다. `errorHandler`의 11000 처리로 `POST /api/bookmarks`도 409임을 확인했습니다.
- [ ] 격리 복구 라우트의 중복 URL 409와 실패 시 격리 항목 유지를 검증합니다.
- [ ] 3.2 및 모듈 매트릭스의 "검증 규칙 1:1 이식" 방침을 조정합니다. 단순 키워드 일치(`robot`, `cloudflare`, `자바스크립트` 등)는 오탐이 없도록 조건을 좁힙니다.
- [ ] 임베딩 장애 시 키워드 검색으로 폴백하고, 검색 오류는 로그에 남깁니다.
- [ ] 수집 대상 URL에서 localhost·내부망 주소를 차단합니다(리다이렉트와 DNS 해석 결과 포함).

### 6.2. 결정이 필요한 항목

- [ ] 인증 및 사용자별 데이터 분리 여부
- [ ] 테스트 도구 선정
- [ ] 기존 SQLite 데이터 이전 여부(이전한다면 임베딩 재생성 필요)
- [ ] `apps/FE`(React) 유지·폐기 여부
- [ ] `text_index`의 한국어 분석기(`lucene.nori` 등) 지정
- [ ] 벡터 검색에서 `embeddingStatus: 'COMPLETED'`를 Atlas filter로 명시할지 결정 (벡터가 없는 문서는 검색되지 않으므로 현재는 불필요, 사용 시 `vector_index`에 filter 필드 추가)
- [x] 중복 URL 응답 코드를 `409 Conflict`로 통일

### 6.3. 마감 일정 (12월 13일)

| 날짜     | 작업                                 |
| :------- | :----------------------------------- |
| 12/8     | 빌드, 중복 URL, 검증기 수정          |
| 12/9     | Atlas 인덱스 생성 및 실제 연동 확인  |
| 12/10    | RRF 및 키워드 폴백                   |
| 12/11~12 | EJS 목록·상세·등록 화면, 그래프 연결 |
| 12/13    | 통합 시험 및 문서 갱신               |

일정이 지연되면 평가 필수 항목이 아닌 한 bulk import와 동기화 API를 후순위로 둡니다.

### 6.4. MVP 범위

마감 전 최소 실행 단위는 빌드 및 서버 기동, 북마크 생성·조회, 임베딩 큐 상태 전이, MongoDB 벡터 검색, 목록·상세 화면으로 고정합니다. bulk import, 동기화 API, 완전한 RRF 고도화 및 그래프 확장은 이 범위가 안정화된 후 진행합니다.

### 6.5. 진행 현황 및 일정 조정 (2026-12-10)

- 완료: 빌드, 서버 기동 및 MongoDB 연결, 임베딩 큐 단건 검증, 중복 URL 409.
- 미완료: 검증기 오탐 수정, Atlas 인덱스 생성, 벡터 검색 검증. 계획 대비 1일 지연되었습니다.

| 날짜 | 조정된 작업 |
| :--- | :--- |
| 12/10 | `vector_index` 생성 및 검색 검증, 검색 오류 로깅, 검증기 오탐 수정 |
| 12/11 | `text_index`, RRF 및 키워드 폴백, EJS 목록·상세 |
| 12/12 | EJS 등록 화면, 그래프 연결, 큐 선점·SSRF 차단 |
| 12/13 | 통합 시험 및 문서 갱신 |
