import type { Request, Response, NextFunction } from "express";
import { gatewayLogger } from "../config/logger.js";
export function errorHandler(
    err: Error,
    req: Request,
    res: Response,
    _next: NextFunction,
) {
    // MongoDB 고유 키(unique index) 위반: 이미 등록된 URL
    if ((err as { code?: number }).code === 11000) {
        res.status(409).json({ error: "Duplicate URL" });
        return;
    }

    gatewayLogger.error("Request failed", {
        path: req.path,
        error: err.message,
    });
    res.status(500).json({ error: "Internal server error" });
}
