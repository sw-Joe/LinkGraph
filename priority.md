# 우선순위 (2026-12-10 17:35 KST 기준)

`status.md`와 `plan.md`(6절)를 기준으로 갱신했다. 빌드, 서버 기동, MongoDB 연결, 임베딩 큐 단건 처리, 중복 URL 409를 확인했다(`PORT=8080`). Atlas 검색 인덱스(`vector_index`, `text_index`)는 아직 생성·확인하지 않았다. 개발 마감은 12월 13일이며, 12/9 예정 작업이 하루 지연되었다.

---

## 1. API 및 Vector DB 연동 전 수정

- [x] **빌드:** `"type": "module"` 추가와 `taskQueue.ts` `.catch` 수정으로 TypeScript 빌드가 통과했다.
- [x] **실행 설정:** 유효한 `GEMINI_API_KEY`, `MONGODB_URI`로 `npm start`와 MongoDB 연결을 확인했다.
- [x] **중복 URL:** `/api/bookmarks/ingest`에서 중복 확인과 저장을 `try` 밖으로 분리했다. `errorHandler`가 unique 위반(11000)을 `409 Conflict`로 변환하며, `/api/bookmarks`와 `/ingest`에서 확인했다.
- [ ] **복구 라우트 중복:** `PUT /api/bookmarks/recover/:isolatedId`에서 중복 URL 409와 격리 항목 유지를 확인한다.
- [x] **검색 오류 로깅:** `searchService.ts`의 `.catch(() => [])`가 Atlas 오류를 숨기므로 로그를 남기도록 수정한다. 인덱스 검증 전에 먼저 적용한다.
- [ ] **검증기:** `robot`, `cloudflare`, `자바스크립트` 등 단순 키워드 일치로 정상 글이 차단되지 않게 조건을 좁힌다.
- [ ] **큐 상태 전이:** `PENDING` 문서를 원자적으로 `PROCESSING`으로 선점한 뒤 임베딩을 호출한다. 서버가 한 대이므로 기동 시 남은 `PROCESSING`은 모두 복구한다.
- [ ] **SSRF:** 공개 배포 전에 localhost·사설망·루프백·링크 로컬 주소를 차단하고 리다이렉트 후 최종 URL과 DNS 결과를 재검증한다.
- [ ] **저장 동작 통일:** `POST /api/bookmarks`도 검증된 본문(`valid.value`)을 저장하게 한다.

## 2. Atlas 인덱스 구성 (진행 중)

Mongoose의 `schema.index()`와 별도로 생성해야 한다. 초기 확인은 Atlas Web UI로, 제출용 재현은 `scripts/initIndexes.ts`(`createSearchIndex()`)로 한다. 생성은 비동기이므로 `READY` 상태를 확인한다. 컬렉션은 `bookmarks`이다.

- [x] `vector_index` 생성 및 `READY` 확인 (현재 `searchService.ts`는 필터를 사용하지 않음)

```json
{
    "fields": [
        { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" }
    ]
}
```

- [ ] `text_index` 생성 (한국어 분석기 `lucene.nori` 기준, RRF 단계에서 사용)

```json
{
    "mappings": {
        "dynamic": false,
        "fields": {
            "title": { "type": "string", "analyzer": "lucene.nori" },
            "content": { "type": "string", "analyzer": "lucene.nori" }
        }
    }
}
```

벡터가 없는 `PENDING`·`FAILED` 문서는 벡터 검색에 나오지 않으므로, `embeddingStatus` 필터는 현재 필요하지 않다. 사용하려면 `vector_index`에 filter 필드를 추가하고 집계 파이프라인에도 동일하게 반영한다.

## 3. 연동 검증

| 항목 | 결과 |
| :--- | :--- |
| 서버 기동 후 `MongoDB connected` 로그 | 확인 |
| `log/be_gateway.log` 기록, `ai_core` 로그의 콘솔 비전파 | 미확인 |
| `POST /api/bookmarks` → `PENDING` → `COMPLETED` | 확인 (`PROCESSING` 전이는 미구현) |
| `embedding.length === 768`, L2 norm 1.0(±10⁻⁶) | 확인 (0.9999999999999999) |
| 같은 URL 재등록 409 (`/api/bookmarks`, `/ingest`) | 확인 |
| `GET /api/search?q=cosine similarity`가 점수와 함께 결과 반환 | 미확인 (`vector_index` 필요) |

검색 결과가 `[]`이면 인덱스 이름(`vector_index`)과 `READY` 여부를 먼저 확인한다.

## 4. 이후 일정

| 날짜 | 작업 |
| :--- | :--- |
| 12/10 | `vector_index` 생성 및 검색 검증, 검색 오류 로깅, 검증기 오탐 수정 |
| 12/11 | `text_index`, RRF 및 키워드 폴백, EJS 목록·상세 |
| 12/12 | EJS 등록 화면, 그래프 연결, 큐 선점·SSRF 차단 |
| 12/13 | 통합 시험 및 문서 갱신 |

일정이 지연되면 평가 필수 항목이 아닌 한 bulk import와 동기화 API를 후순위로 둔다. 빌드, 단건 임베딩 큐, 벡터 검색, 기본 RRF 및 목록·상세 화면을 MVP 필수 범위로 고정한다.

## 5. 결정이 필요한 항목

- [ ] 인증 및 사용자별 데이터 분리 여부
- [ ] 테스트 도구
- [ ] 기존 SQLite 데이터 이전 여부
- [ ] `apps/FE`(React) 유지·폐기 여부
