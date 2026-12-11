import { Schema, model } from "mongoose";

const fields = {
    url: { type: String, required: true },
    title: { type: String, required: true },
    content: { type: String, required: true },
    embedding: { type: [Number], default: undefined },
    embeddingStatus: {
        type: String,
        enum: ["PENDING", "PROCESSING", "COMPLETED", "FAILED"],
        default: "PENDING",
    },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
};
const bookmarkSchema = new Schema(fields, { timestamps: false });
bookmarkSchema.index({ url: 1 }, { unique: true });
bookmarkSchema.index({ embeddingStatus: 1 });
const isolatedSchema = new Schema(
    { ...fields, isolationReason: { type: String, required: true } },
    { timestamps: false },
);
isolatedSchema.index({ url: 1 }, { unique: true });

export const Bookmark = model("Bookmark", bookmarkSchema);
export const IsolatedBookmark = model("IsolatedBookmark", isolatedSchema);
