import { Bookmark } from "../models/Bookmark.js";
import { coreLogger } from "../config/logger.js";
import { embed } from "./embeddingService.js";
export async function search(query: string, limit = 20) {
    const vector = await embed(query, "RETRIEVAL_QUERY");
    const docs = await Bookmark.aggregate([
        {
            $vectorSearch: {
                index: "vector_index",
                path: "embedding",
                queryVector: vector,
                numCandidates: 200,
                limit,
            },
        },
        {
            $project: {
                url: 1,
                title: 1,
                content: 1,
                score: { $meta: "vectorSearchScore" },
            },
        },
    ]).catch((e) => {  // 벡터 검색에 실패한 경우 - TODO: 키워드 검색 또는 다른 대안 정의 & 설정
            coreLogger.error("Vector search failed", { error: String(e) });
            return [];
        });
    return docs;
}
