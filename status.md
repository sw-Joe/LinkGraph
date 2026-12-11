# LinkGraph 진행 상황

- 기준일: 2026-12-12
- 기준 자료: 현재 `BE/`, `FE/` 코드 및 설정
- 상태 표기: 체크는 구현 또는 확인 완료, 미체크는 미구현·미검증
- 이번 문서 정리에서는 빌드, 테스트, 서버 및 외부 서비스 연결을 실행하지 않음

## 요약

- 백엔드: Node.js/TypeScript, Express, MongoDB, Gemini 임베딩
- 프런트엔드: React, Vite, TypeScript
- 구현: 북마크 등록·조회·삭제, URL 수집, 격리 복구, 임베딩 큐, Atlas 벡터 검색, 그래프 엣지 계산 함수
- 미구현: RRF·키워드 폴백, 그래프 API, 수정 API, bulk import, 동기화·인덱싱 상태 API
- 연동 위험: FE는 `127.0.0.1:8000`을 호출하지만 BE 기본 포트는 `3000`; FE가 호출하는 그래프·수정 API는 BE에 없음
- 실행 확인: 2026-12-10 기록상 서버·MongoDB 연결, 임베딩 큐 단건 완료, 중복 URL 409 확인
- 미확인: 현재 Atlas 인덱스 상태 및 검색 동작, 현재 빌드·테스트 결과, FE와 BE 통신

## Phase 1 — 기반 인프라 및 데이터 계층

- [x] TypeScript 설정 및 `dev`/`build`/`start` 스크립트
- [x] Zod 환경변수 검증, MongoDB 연결, Winston 파일 로거
- [x] Mongoose 북마크/격리 북마크 모델, 요청 로거, 오류 처리기
- [x] `vector_index` 생성 및 768차원 Cosine 설정 확인 기록
- [ ] `text_index` Atlas 인덱스 생성 및 검색 검증
- [ ] 파일 로그 분리 및 콘솔 비전파 동작 검증
- [x] 빌드 및 MongoDB 연결 확인 기록(2026-12-10)

## Phase 2 — 수집·검증·임베딩

- [x] `fetch` + Readability 본문 추출
- [x] 본문 검증: 빈 본문, 짧은 본문, 오류/WAF/JS 안내문, 특수문자 비율
- [x] Gemini 임베딩: 768차원 확인 및 L2 정규화
- [x] 직렬 메모리 큐, 호출 간격 제한, 지수형 재시도, 시작 시 대기 문서 재적재
- [x] 임베딩 큐 단건 `PENDING` → `COMPLETED` 확인 기록
- [ ] 큐 원자적 선점 및 `PROCESSING` 상태 전이
- [ ] 재기동 복구 동작 검증
- [ ] Netscape HTML/백업 JSON 파서 및 bulk import
- [ ] 콘텐츠 검증 및 큐 복구 테스트 실행

## Phase 3 — 검색·그래프·API

- [x] API 라우트: 목록, 단건 조회, 생성, 삭제, URL 수집, 격리 복구, 검색
- [x] Atlas `$vectorSearch` 검색 구현
- [x] 검색 오류 로그 기록
- [x] 그래프 엣지 계산 함수 구현
- [x] 중복 URL 409 응답 확인 기록
- [ ] `$search` 및 RRF 검색
- [ ] 임베딩 장애 시 키워드 폴백
- [ ] 그래프 계산을 API와 프런트엔드에 연결
- [ ] 북마크 수정, 동기화, 인덱싱 상태, bulk import API
- [ ] 격리 복구 라우트 중복·실패 동작 검증

## Phase 4 — 프런트엔드 및 통합

- [x] React/Vite 검색 화면 및 ForceGraph 그래프 화면
- [x] 도메인별 노드 묶기/펼치기 프런트엔드 처리
- [ ] FE 백엔드 주소 및 API 요청/응답 계약 일치
- [ ] FE에서 사용하는 그래프 API 구현 또는 FE 호출 조정
- [ ] 수정 UI와 백엔드 지원 여부 일치
- [ ] FE↔BE 통합 검증
- [ ] EJS SSR: 현재 사용하지 않음

## 코드 검토에서 확인된 미완료 항목

- [ ] URL 수집 SSRF 방어: localhost·사설망·리다이렉트 및 DNS 재검증
- [ ] 큐 작업 원자적 선점 및 중복 실행 방지
- [ ] 생성 라우트에서 검증된 본문을 저장하도록 처리 통일
- [ ] Atlas 벡터 검색 실환경 검증
- [ ] `text_index`·RRF·키워드 폴백 필요 여부 결정 및 적용

## 연동 검증 기록 (2026-12-10)

- `npm run build`: 통과
- `npm start` 및 MongoDB 연결: 통과 (`PORT=8080`)
- `POST /api/bookmarks`: `202`, `PENDING`
- 큐 처리: `COMPLETED`, 768차원, L2 norm 약 1.0
- 중복 URL 등록 및 수집: `409 Duplicate URL`
- 격리 복구 중복 URL: 미확인
- Atlas 검색 인덱스 및 `GET /api/search`: 미확인

## 다음 작업

1. FE와 BE의 주소, ID, 오류 응답 및 라우트 계약을 맞춘다.
2. URL 수집 SSRF 방어를 추가한다.
3. 큐 원자적 선점과 복구 정책을 구현한다.
4. Atlas 벡터 검색 및 인덱스를 실환경에서 확인한다.
5. RRF/키워드 폴백 및 그래프 API의 필요 범위를 결정한다.
6. 빌드, 테스트, FE↔BE 통합 결과를 문서에 기록한다.
