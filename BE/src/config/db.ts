import mongoose from "mongoose";
import { env } from "./env.js";
import { gatewayLogger } from "./logger.js";

export async function connectDb(): Promise<void> {
    await mongoose.connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        retryWrites: true,
    });
    gatewayLogger.info("MongoDB connected");
}
