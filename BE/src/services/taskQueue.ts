import { Bookmark } from "../models/Bookmark.js";
import { embed } from "./embeddingService.js";
import { coreLogger } from "../config/logger.js";

let tail = Promise.resolve();
let last = 0;
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function enqueue(id: string) {
    tail = tail
        .then(async () => {
            await delay(Math.max(0, 1000 - (Date.now() - last)));
            last = Date.now();
            for (let attempt = 0; attempt < 5; attempt++) {
                try {
                    const doc = await Bookmark.findById(id);
                    if (!doc) return;
                    doc.embedding = await embed(`${doc.title}\n${doc.content}`);
                    doc.embeddingStatus = "COMPLETED";
                    await doc.save();
                    return;
                } catch (e) {
                    if (attempt === 4) {
                        await Bookmark.findByIdAndUpdate(id, {
                            embeddingStatus: "FAILED",
                        });
                        coreLogger.error("Embedding task failed", {
                            id,
                            error: String(e),
                        });
                    } else await delay(500 * 2 ** attempt);
                }
            }
        })
        .catch((e) => {
            coreLogger.error("Queue failure", { error: String(e) });
        });
    return tail;
}
export async function recoverPending() {
    const docs = await Bookmark.find({
        embeddingStatus: { $in: ["PENDING", "FAILED", "PROCESSING"] },
    }).select("_id");
    for (const d of docs) void enqueue(String(d._id));
}
