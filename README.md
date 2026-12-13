# LinkGraph

북마크 URL의 본문을 정제해 저장하고, 키워드와 의미를 함께 사용하는 **하이브리드 검색**과 **연관 그래프**로 탐색하는 개인용 지식 허브 웹 서비스입니다.

- 백엔드: Node.js (TypeScript), Express, MongoDB Atlas (Mongoose)
- 임베딩: Google Gemini `gemini-embedding-001` (768차원, L2 정규화)
- 검색: Atlas `$vectorSearch` + `$search`(BM25, `lucene.nori`) 후보를 **직접 구현한 RRF**로 융합
- 프런트엔드: React, Vite, TypeScript, force-graph

## 폴더 구조

```text
BE/
├── src/
│   ├── config/        환경변수(Zod 검증), DB 연결, 로거
│   ├── models/        Bookmark, IsolatedBookmark (Mongoose)
│   ├── schemas/       요청 검증(Zod)
│   ├── services/
│   │   ├── scraperService.ts     fetch + jsdom + Readability 본문 추출
│   │   ├── contentValidator.ts   본문 검증(404·WAF·JS 안내문, 길이, 노이즈)
│   │   ├── embeddingService.ts   Gemini 임베딩, L2 정규화
│   │   ├── taskQueue.ts          직렬 임베딩 큐(간격 제한, 재시도, 기동 시 복구)
│   │   ├── rrf.ts                Reciprocal Rank Fusion
│   │   ├── searchService.ts      벡터 + 키워드 후보 조회 후 RRF 융합
│   │   └── graphService.ts       코사인 유사도 기반 연관 간선 계산
│   ├── middlewares/   요청 로깅, 통합 오류 처리
│   ├── routes/        REST API
│   └── app.ts
├── tests/             node:test 단위 테스트(검증기, RRF)
└── scripts/seed.mjs   시연용 데이터 등록 스크립트
FE/
└── src/               React 화면(등록·검색·수정·삭제·연관 그래프)
```

## 사전 준비

- Node.js 22 LTS 이상
- MongoDB Atlas 클러스터 (M0 무료 플랜으로 동작 확인)
- Google Gemini API 키

### Atlas 검색 인덱스

`bookmarks` 컬렉션에 아래 두 인덱스를 만듭니다. 이름은 정확히 같아야 합니다.

**`vector_index`** (Vector Search)

```json
{
    "fields": [
        {
            "type": "vector",
            "path": "embedding",
            "numDimensions": 768,
            "similarity": "cosine"
        }
    ]
}
```

**`text_index`** (Search)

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

## 실행 방법

### 1. 백엔드

```bash
cd BE
cp .env.example .env
npm install
npm run build
npm start
```

`.env` 항목:

| 변수 | 필수 | 설명 |
| :--- | :---: | :--- |
| `MONGODB_URI` | O | Atlas 연결 문자열 (DB 이름 포함) |
| `GEMINI_API_KEY` | O | Gemini API 키 |
| `PORT` | | 서버 포트 (기본 3000). **프런트 개발 서버의 프록시가 8080을 가리키므로 `PORT=8080`으로 설정** |
| `GEMINI_MODEL` | | 기본 `gemini-embedding-001` |

필수 변수가 없으면 서버는 시작 시 검증 오류를 내고 종료합니다.

### 2. 프런트엔드

백엔드가 8080에서 실행 중인 상태에서:

```bash
cd FE
npm install
npm run dev
```

브라우저에서 `http://localhost:5173`을 엽니다. `/api` 요청은 Vite 프록시를 통해 백엔드로 전달됩니다.

### 3. 시연 데이터 (선택)

```bash
cd BE
node scripts/seed.mjs            # 기본 http://127.0.0.1:8080
```

데이터베이스·네트워크·요리·운영체제 주제의 문서 12건을 등록합니다. 임베딩이 끝나는 데 약 20~30초가 걸립니다.

### 4. 테스트

```bash
cd BE
npm test
```

## REST API

| 메서드 | 경로 | 설명 | 주요 응답 |
| :--- | :--- | :--- | :--- |
| GET | `/api/bookmarks` | 목록 | 200 |
| POST | `/api/bookmarks` | 제목·본문 직접 등록 | 202, 409(중복), 422(본문 검증 실패) |
| POST | `/api/bookmarks/ingest` | URL로 본문 수집 후 등록 | 202(등록 또는 격리), 409(중복) |
| GET | `/api/bookmarks/:id` | 단건 조회 | 200, 404 |
| PUT | `/api/bookmarks/:id` | 제목·본문 수정(재임베딩) | 202, 404, 422 |
| DELETE | `/api/bookmarks/:id` | 삭제 | 204 |
| PUT | `/api/bookmarks/recover/:isolatedId` | 격리 자료 보정 후 복구 | 202, 404, 409, 422 |
| GET | `/api/search?q=&limit=` | 하이브리드 검색(RRF) | 200 |
| GET | `/api/graph?threshold=` | 코사인 유사도 연관 그래프 | 200 |

## 동작 방식

1. **수집:** URL을 받아 본문을 정제하고 검증합니다. 404·차단·자바스크립트 필요 페이지나 짧은 본문은 `IsolatedBookmark`에 격리하고, 사용자가 보정해 복구할 수 있습니다.
2. **임베딩:** 저장 직후 상태는 `PENDING`이고, 직렬 큐가 Gemini API를 호출해 768차원 벡터를 만든 뒤 `COMPLETED`로 바꿉니다. 실패하면 재시도하고, 서버 재시작 시 미완료 문서를 다시 큐에 넣습니다.
3. **검색:** 질의를 임베딩해 벡터 검색을 하고, 같은 질의로 키워드 검색을 한 뒤 두 순위를 RRF(`Σ 1/(k+rank)`, k=60)로 합칩니다. 한쪽이 실패하면 로그를 남기고 나머지 결과로 응답합니다.
4. **그래프:** 임베딩이 끝난 문서 쌍의 코사인 유사도가 임계값(기본 0.8) 이상이면 간선을 만듭니다. 임계값은 시연 데이터에서 간선 수와 주제 일치 여부를 비교해 정했습니다.

## 한계와 향후 과제

- URL 수집 시 사설망·localhost 주소 차단(SSRF 방어)이 없습니다.
- 임베딩 큐는 프로세스 내 메모리 큐이며, 여러 인스턴스에서의 중복 처리를 막는 원자적 선점은 구현하지 않았습니다.
- 브라우저 북마크 파일 일괄 가져오기, 인증과 사용자별 분리, 태그·메모는 구현하지 않았습니다.
- 화면은 React로 구현했고, 서버 사이드 렌더링(EJS)은 사용하지 않았습니다.

## AI 활용

Gemini, Codex, Claude를 초안 작성, 코드 검수, 오류 수정에 사용했습니다. 활용 범위와 직접 구현·검증한 부분은 결과 보고서에 기재했습니다.
