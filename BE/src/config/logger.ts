import fs from "node:fs";
import path from "node:path";
import winston from "winston";

// Helper to get 'YYYYMMDD_HHmmss' string
const getTimestampStr = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
};

const dir = path.resolve(process.cwd(), "log");
fs.mkdirSync(dir, { recursive: true });

const format = winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
);

export const gatewayLogger = winston.createLogger({
    level: "info",
    format,
    transports: [
        new winston.transports.File({
            filename: path.join(dir, `be_gateway_${getTimestampStr()}.log`),
        }),
    ],
});
export const coreLogger = winston.createLogger({
    level: "info",
    format,
    transports: [
        new winston.transports.File({
            filename: path.join(dir, `core_runtime_${getTimestampStr()}.log`),
        }),
    ],
});
