import { Router } from "express";
import { isValidObjectId } from "mongoose";
import { cosineEdges } from "../services/graphService.js";
import { Bookmark, IsolatedBookmark } from "../models/Bookmark.js";
import { ingestSchema, createSchema } from "../schemas/bookmark.schema.js";
import { scrape } from "../services/scraperService.js";
import { validateContent } from "../services/contentValidator.js";
import { enqueue } from "../services/taskQueue.js";
import { search } from "../services/searchService.js";
export const api = Router();

/**
 * @route GET /api/bookmarks
 * @description 북마크 목록 조회 (최신순, 최대 500건, 임베딩 제외)
 * @query 없음
 * @response 200 최신순 북마크 배열 (최대 500건)
 */
api.get("/bookmarks", async (_q, res) =>
    res.json(
        await Bookmark.find()
            .select("-embedding")
            .sort({ createdAt: -1 })
            .limit(500),
    ),
);

/**
 * @route POST /api/bookmarks
 * @description 사용자가 url, title, content를 직접 입력해 북마크 등록
 *   (스크래핑 없음, 본문 검증 후 임베딩 큐에 등록)
 * @body { url, title, content } - createSchema로 검증
 * @response 202 생성된 Bookmark (embeddingStatus: PENDING)
 * @response 422 본문 검증 실패 (예: ERR_TOO_SHORT_CONTENT)
 * @response 400 요청 형식 오류 (ZodError)
 * @response 409 URL unique 인덱스 중복
 */
api.post("/bookmarks", async (req, res) => {
    const p = createSchema.parse(req.body),
        valid = validateContent(p.title, p.content);
    if (!valid.ok) return res.status(422).json({ error: valid.value });
    const doc = await Bookmark.create(p);
    void enqueue(String(doc._id));
    res.status(202).json(doc);
});

/**
 * @route POST /api/bookmarks/ingest
 * @description URL만 받아 본문을 스크래핑한 뒤 검증하고 등록
 *   - 성공: Bookmark 저장 후 임베딩 큐 등록
 *   - 실패: IsolatedBookmark(격리 컬렉션)에 저장, 이후 recover로 복구 가능
 * @body { url, title?, content? } - ingestSchema로 검증
 * @response 202 생성된 Bookmark 또는 { status: "isolated", bookmark }
 * @response 409 이미 등록된 URL
 * @response 202 본문 추출/검증 실패 시 격리 항목
 * @response 400 요청 형식 오류 (ZodError)
 * @sideEffect 성공 시 임베딩 큐 등록; 수집/검증 실패는 격리 컬렉션에 upsert
 */
api.post("/bookmarks/ingest", async (req, res) => {
    const p = ingestSchema.parse(req.body);
    // 스크래핑 전에 중복 확인 - 필요한 외부 요청 방지
    if (await Bookmark.exists({ url: p.url }))
        return res.status(409).json({ error: "Duplicate URL" });

    let title: string;
    let content: string;
    try {
        const page = await scrape(p.url);
        title = p.title || page.title; // 사용자 입력 제목 우선
        const valid = validateContent(title, page.content);
        if (!valid.ok) throw new Error(valid.value); // 격리 사유로 전달
        content = valid.value;
    } catch (e) {
        // 스크래핑,검증 실패는 격리 컬렉션에 upsert하고 종료
        const reason = e instanceof Error ? e.message : "SCRAPE_FAILED";
        const doc = await IsolatedBookmark.findOneAndUpdate(
            { url: p.url },
            {
                $set: {
                    title: p.title || new URL(p.url).hostname,
                    content: p.content || "",
                    isolationReason: reason,
                    updatedAt: new Date(),
                },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true },
        );
        return res.status(202).json({ status: "isolated", bookmark: doc });
    }

    // 수집 및 검증 성공
    // 저장 오류는 catch에 잡히지 않고 errorHandler로 전달
    const doc = await Bookmark.create({ url: p.url, title, content });
    void enqueue(String(doc._id));
    return res.status(202).json(doc);
});

/**
 * @route GET /api/search?q=키워드
 * @description 질의를 임베딩해 벡터 유사도 검색 (RRF·키워드 폴백은 미구현)
 * @query q 검색 질의 (선택, 기본값 빈 문자열)
 * @query limit 결과 개수 (선택, 기본값 20, 범위 1–50)
 * @response 200 검색 결과 배열 (_id 대신 문자열 id 포함)
 * @response 500 임베딩 처리 실패
 */
api.get("/search", async (req, res) => {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const results = await search(String(req.query.q || ""), limit);
    res.json(results.map(({ _id, ...r }) => ({ id: String(_id), ...r })));
});

/**
 * @route GET /api/graph
 * @description 임베딩 완료 북마크의 쌍별 코사인 유사도 그래프 조회
 * @query threshold 엣지 최소 유사도 (선택, 기본값 0.85, 범위 0–0.99)
 * @response 200 { nodes: [{ id, title, url }], edges: [{ source, target, value }] }
 * @note Atlas 검색 인덱스는 사용하지 않으며 저장된 임베딩을 직접 비교
 */
api.get("/graph", async (req, res) => {
    const t = Math.min(0.99, Math.max(0, Number(req.query.threshold) || 0.8));
    const docs = await Bookmark.find({ embeddingStatus: "COMPLETED" })
        .select("title url embedding")
        .lean();
    const edges = cosineEdges(
        docs.map((d) => d.embedding as number[]),
        t,
    ).map((e) => ({
        source: String(docs[e.source]._id),
        target: String(docs[e.target]._id),
        value: e.weight,
    }));
    res.json({
        nodes: docs.map((d) => ({
            id: String(d._id),
            title: d.title,
            url: d.url,
        })),
        edges,
    });
});

/**
 * @route GET /api/bookmarks/:id
 * @description 북마크 단건 조회
 * @param id MongoDB ObjectId
 * @response 200 북마크 문서
 * @response 404 ID가 잘못되었거나 북마크가 없음
 */
api.get("/bookmarks/:id", async (req, res) => {
    const b = await Bookmark.findById(req.params.id);

    if (!b) return res.status(404).json({ error: "Not found" });
    res.json(b);
});

/**
 * @route PUT /api/bookmarks/:id
 * @description 북마크 제목·본문 수정 후 임베딩 재생성 요청
 * @param id MongoDB ObjectId
 * @body { url, title, content } - createSchema로 검증
 * @response 202 수정된 북마크 (임베딩 상태 PENDING)
 * @response 400 요청 형식 오류 (ZodError)
 * @response 404 ID가 잘못되었거나 북마크가 없음
 * @response 422 본문 검증 실패
 * @sideEffect 기존 임베딩 제거 후 임베딩 큐 등록
 */
api.put("/bookmarks/:id", async (req, res) => {
    if (!isValidObjectId(req.params.id))
        return res.status(404).json({ error: "Not found" });
    const p = createSchema.parse(req.body);
    const valid = validateContent(p.title, p.content);
    if (!valid.ok) return res.status(422).json({ error: valid.value });
    const doc = await Bookmark.findByIdAndUpdate(
        req.params.id,
        {
            $set: {
                title: p.title,
                content: valid.value,
                embeddingStatus: "PENDING",
            },
            $unset: { embedding: 1 },
        },
        { new: true },
    );
    if (!doc) return res.status(404).json({ error: "Not found" });
    void enqueue(String(doc._id));
    res.status(202).json(doc);
});

/**
 * @route DELETE /api/bookmarks/:id
 * @description 북마크 삭제 (없는 ID도 204)
 * @param id MongoDB ObjectId
 * @response 204 본문 없음
 */
api.delete("/bookmarks/:id", async (req, res) => {
    await Bookmark.findByIdAndDelete(req.params.id);
    res.sendStatus(204);
});

/**
 * @route PUT /api/bookmarks/recover/:isolatedId
 * @description 격리된 항목을 사용자가 보정한 제목·본문으로 정식 북마크로 복구
 *   (검증 통과 → Bookmark 생성 → 격리 항목 삭제 → 임베딩 큐 등록)
 * @body { url, title, content } - createSchema로 검증
 * @response 202 생성된 Bookmark
 * @response 404 격리 항목 없음
 * @response 422 본문 검증 실패
 * @response 409 복구하려는 URL이 이미 등록됨
 * @response 400 요청 형식 오류 (ZodError)
 */
api.put("/bookmarks/recover/:isolatedId", async (req, res) => {
    const p = createSchema.parse(req.body),
        iso = await IsolatedBookmark.findById(req.params.isolatedId);

    if (!iso) return res.status(404).json({ error: "Not found" });
    const valid = validateContent(p.title, p.content);

    if (!valid.ok) return res.status(422).json({ error: valid.value });
    const doc = await Bookmark.create({ ...p, content: valid.value });
    await iso.deleteOne(); // 생성 성공 후에만 격리 항목 삭제
    void enqueue(String(doc._id));
    res.status(202).json(doc);
});
