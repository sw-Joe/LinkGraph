/**
 * Reciprocal Rank Fusion: 여러 순위 목록을 하나로
 * 문서 점수 = \sigma 1 / (k + rank)  (rank는 각 목록에서의 1부터 시작하는 순위)
 * -> 점수 크기가 서로 다른 검색 결과(벡터/키워드) 순위만으로 결합
 */
export function rrfFuse<T extends { _id: unknown }>(
    lists: T[][],
    k = 60,
    limit = 20,
): (T & { score: number })[] {
    const fused = new Map<string, { doc: T; score: number }>();
    for (const list of lists) {
        list.forEach((doc, i) => {
            const id = String(doc._id);
            const add = 1 / (k + i + 1);
            const hit = fused.get(id);
            if (hit) hit.score += add;
            else fused.set(id, { doc, score: add });
        });
    }
    return [...fused.values()]
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ doc, score }) => ({ ...doc, score }));
}
