import type { Request, Response, NextFunction } from "express";
import { gatewayLogger } from "../config/logger.js";
export function requestLogger(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();
    res.on("finish", () =>
        gatewayLogger.info("HTTP request", {
            method: req.method,
            path: req.path,
            status: res.statusCode,
            durationMs: Date.now() - start,
        }),
    );
    next();
}
