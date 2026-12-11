import { Router } from "express";
import { Bookmark, IsolatedBookmark } from "../models/Bookmark.js";
import { ingestSchema, createSchema } from "../schemas/bookmark.schema.js";
import { scrape } from "../services/scraperService.js";
import { validateContent } from "../services/contentValidator.js";
import { enqueue } from "../services/taskQueue.js";
import { search } from "../services/searchService.js";
export const api = Router();

/**
 * @route GET /api/bookmarks
 * @description 북마크 목록 조회 (최신순, 최대 500건)
 * @response 200 Bookmark[]
 */
api.get("/bookmarks", async (_q, res) =>
    res.json(await Bookmark.find().sort({ createdAt: -1 }).limit(500)),
);

/**
 * @route POST /api/bookmarks
 * @description 사용자가 url, title, content를 직접 입력해 북마크 등록
 *   (스크래핑 없음, 본문 검증 후 임베딩 큐에 등록)
 * @body { url, title, content } - createSchema로 검증
 * @response 202 생성된 Bookmark (embeddingStatus: PENDING)
 * @response 422 본문 검증 실패 (예: ERR_TOO_SHORT_CONTENT)
 * @response 400 요청 형식 오류 (ZodError)
 * @todo 중복 URL은 현재 500, errorHandler에서 409로 변환 필요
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
 * @response 400 요청 형식 오류 (ZodError)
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
        title = p.title || page.title;  // 사용자 입력 제목 우선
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
 * @response 200 검색 결과 배열 (q가 비면 빈 문자열로 검색)
 */
api.get("/search", async (req, res) =>
    res.json(await search(String(req.query.q || ""))),
);

/**
 * @route GET /api/bookmarks/:id
 * @description 북마크 단건 조회
 * @response 200 Bookmark
 * @response 404 존재하지 않음
 */
api.get("/bookmarks/:id", async (req, res) => {
    const b = await Bookmark.findById(req.params.id);

    if (!b) return res.status(404).json({ error: "Not found" });
    res.json(b);
});

/**
 * @route DELETE /api/bookmarks/:id
 * @description 북마크 삭제 (없는 ID도 204)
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
 * @todo 중복 URL은 현재 500, errorHandler에서 409로 변환 필요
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
