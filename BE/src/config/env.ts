import "dotenv/config";
import { z } from "zod";
const schema = z.object({
    MONGODB_URI: z.string().url(),
    GEMINI_API_KEY: z.string().min(1),
    PORT: z.coerce.number().int().positive().default(3000),
    GEMINI_MODEL: z.string().default("gemini-embedding-001"),
});
export const env = schema.parse(process.env);
