import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
export async function embed(
    text: string,
    taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" = "RETRIEVAL_DOCUMENT",
): Promise<number[]> {
    const result = await client.models.embedContent({
        model: env.GEMINI_MODEL,
        contents: text,
        config: { taskType, outputDimensionality: 768 },
    });
    const v = result.embeddings?.[0]?.values;
    if (!v || v.length !== 768)
        throw new Error("Gemini returned an invalid embedding");
    const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    if (!norm) throw new Error("Gemini returned a zero vector");
    return v.map((x) => x / norm);
}
