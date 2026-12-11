export function cosineEdges(
    vectors: number[][],
    threshold = 0.65,
): Array<{ source: number; target: number; weight: number }> {
    const n = vectors.length,
        out = [];
    for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
            let dot = 0;
            for (
                let k = 0;
                k < Math.min(vectors[i].length, vectors[j].length);
                k++
            )
                dot += vectors[i][k] * vectors[j][k];
            if (dot >= threshold)
                out.push({ source: i, target: j, weight: dot });
        }
    return out;
}
