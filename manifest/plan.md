# LinkGraph 개발 계획

## 목표

- 북마크를 수집·검증하고 검색 가능한 지식 자료로 관리
- Gemini 임베딩과 MongoDB Atlas 벡터 검색으로 의미 기반 검색 제공
- React 그래프 화면에서 북마크와 도메인 관계 탐색
- 검색 결과를 근거로 답변을 생성하는 RAG 기능은 현재 구현 범위에 포함되지 않음

## 현재 구성

- `BE/`: Node.js 24+, TypeScript, Express, MongoDB/Mongoose, Gemini API
- `FE/`: React, Vite, TypeScript, ForceGraph
- 주요 백엔드 모듈:
  - `BE/src/config/`: 환경변수, DB, 로깅
  - `BE/src/models/`: 북마크 및 격리 북마크 모델
  - `BE/src/services/`: 본문 검증, 수집, 임베딩, 큐, 검색, 그래프 엣지 계산
  - `BE/src/routes/apiRoutes.ts`: REST API
- 주요 프런트엔드 모듈:
  - `FE/src/components/`: 검색 및 그래프 화면
  - `FE/src/utils/`: API 클라이언트와 그래프 데이터 가공

## 구현 현황

- 완료된 구현:
  - Zod 환경변수 검증 및 MongoDB 연결
  - 북마크/격리 북마크 모델과 URL unique 인덱스
  - URL 본문 수집 및 콘텐츠 검증
  - Gemini 768차원 임베딩과 L2 정규화
  - 직렬 임베딩 큐, 간격 제한, 재시도 및 시작 시 대기 작업 조회
  - 북마크 등록·조회·삭제, URL 수집, 격리 복구, 벡터 검색 API
  - 벡터 검색 오류 로깅
  - 그래프 엣지 계산 함수와 React 그래프 화면
- 실행 확인 기록(2026-12-10):
  - TypeScript 빌드 및 MongoDB 연결
  - 임베딩 큐 단건 `PENDING` → `COMPLETED`
  - 768차원 임베딩과 L2 정규화
  - 중복 URL 등록 시 409 응답
- 미구현 또는 미검증:
  - FE와 BE의 API 주소·요청/응답·ID 계약 통합
  - 그래프 데이터 API 및 북마크 수정 API
  - 큐의 원자적 선점과 `PROCESSING` 전이
  - URL 수집 SSRF 방어
  - RRF, 키워드 검색 및 임베딩 장애 폴백
  - bulk import, 동기화 및 인덱싱 상태 API
  - Atlas 인덱스와 벡터 검색 실환경 검증
  - 현재 빌드·테스트 및 FE↔BE 통합 검증

## 개발 우선순위

### 1. 프런트엔드와 백엔드 연동

- FE 기본 주소 `http://127.0.0.1:8000`을 Express 포트 설정과 일치
- 생성 요청을 `/api/bookmarks` 또는 `/api/bookmarks/ingest` 계약에 맞춤
- 숫자 ID 기대를 MongoDB ObjectId 형식에 맞춤
- FE의 그래프·수정 요청을 지원할 API를 구현하거나 UI 동작을 조정
- 오류 응답 필드와 성공 응답 형식을 양쪽에서 통일

### 2. 안전성 및 큐 신뢰성

- SSRF 방어:
  - localhost, 사설망, 루프백, 링크 로컬 주소 차단
  - 리다이렉트 후 주소 및 DNS 해석 결과 재검증
- 임베딩 큐:
  - DB 원자 연산으로 작업 선점
  - `PENDING → PROCESSING → COMPLETED/FAILED` 상태 전이
  - 재기동 시 처리 중 작업의 복구 기준 결정 및 검증
- 격리 복구의 중복 URL 및 실패 시 격리 자료 유지 확인

### 3. 검색 및 그래프 검증

- Atlas `vector_index` 설정과 검색 결과 확인
- `text_index`, RRF, 키워드 폴백의 필요 여부 결정 후 구현
- 그래프 데이터 API와 프런트 그래프 연결
- 벡터 정규화 및 엣지 임계값 정책 확인

### 4. 검증 및 후속 기능

- TypeScript 빌드 및 콘텐츠 검증 테스트 실행
- 북마크 등록·중복·수집 실패·복구·검색 API 통합 검증
- FE↔BE 연동 검증
- 필요성이 확인되면 bulk import, 동기화, 인덱싱 상태 API 추가
- 인증, 사용자별 자료 분리, 기존 SQLite 데이터 이전 여부 결정

## 설계 결정 및 범위

- 데이터 저장소: MongoDB Atlas
- 임베딩: Gemini `gemini-embedding-001`, 출력 768차원, L2 정규화
- 본문 추출: `fetch` + `jsdom` + Readability
- API: Express JSON REST API
- 사용자 화면: React/Vite. EJS SSR은 현재 목표에서 제외
- 검색: 현재 벡터 검색. RRF와 키워드 검색은 필요성 확인 후 추가
- 큐: 현재 프로세스 내 직렬 큐. 다중 인스턴스 배포 전 DB 기반 선점 필요

## 참고

- 진행 상황: [`../status.md`](../status.md)
- 우선순위: [`../priority.md`](../priority.md)
- 계획의 완료 여부는 문서 체크만으로 판단하지 않고, 구현 또는 실행 근거를 함께 확인
