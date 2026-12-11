import { Bookmark } from "../models/Bookmark.js";
import { embed } from "./embeddingService.js";
import { coreLogger } from "../config/logger.js";
import { rrfFuse } from "./rrf.js";

const CANDIDATES = 30; // 각 검색에서 가져올 후보 수
const PROJECT = { url: 1, title: 1, content: 1 };

/** 의미 검색: 질의를 임베딩해 Atlas vector_index에서 유사 문서를 찾는다. */
async function vectorSearch(query: string) {
    const vector = await embed(query, "RETRIEVAL_QUERY");
    return Bookmark.aggregate([
        {
            $vectorSearch: {
                index: "vector_index",
                path: "embedding",
                queryVector: vector,
                numCandidates: 200,
                limit: CANDIDATES,
            },
        },
        { $project: PROJECT },
    ]);
}

/** 키워드 검색: Atlas text_index(BM25 계열)로 질의어가 포함된 문서를 찾는다. */
function keywordSearch(query: string) {
    return Bookmark.aggregate([
        {
            $search: {
                index: "text_index",
                text: { query, path: ["title", "content"] },
            },
        },
        { $limit: CANDIDATES },
        { $project: PROJECT },
    ]);
}

/**
 * 하이브리드 검색: 두 후보군을 병렬로 가져와 RRF로 융합한다.
 * 한쪽이 실패하면 로그를 남기고 나머지 결과만 사용한다.
 */
export async function search(query: string, limit = 20) {
    const q = query.trim();
    if (!q) return [];
    const [vec, kw] = await Promise.allSettled([
        vectorSearch(q),
        keywordSearch(q),
    ]);
    if (vec.status === "rejected")
        coreLogger.error("Vector search failed", { error: String(vec.reason) });
    if (kw.status === "rejected")
        coreLogger.error("Keyword search failed", { error: String(kw.reason) });
    const lists = [vec, kw].flatMap((r) =>
        r.status === "fulfilled" ? [r.value] : [],
    );
    return rrfFuse(lists, 60, limit);
}
