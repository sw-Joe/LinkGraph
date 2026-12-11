import { z } from "zod";

export const ingestSchema = z.object({
    url: z
        .url()
        .refine((v) => ["http:", "https:"].includes(new URL(v).protocol)),
    title: z.string().max(255).optional(),
    content: z.string().optional(),
});
export const createSchema = z.object({
    url: z.url(),
    title: z.string().trim().min(1).max(255),
    content: z.string().min(5),
});
