import express from "express";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { connectDb } from "./config/db.js";
import { recoverPending } from "./services/taskQueue.js";
import { api } from "./routes/apiRoutes.js";
import { requestLogger } from "./middlewares/ubiquitousLogger.js";
import { errorHandler } from "./middlewares/errorHandler.js";

const app = express();

app.use(express.json({ limit: "10mb" }));
app.use(requestLogger);
app.use("/api", api);
app.use(
    (
        err: Error,
        _req: express.Request,
        res: express.Response,
        next: express.NextFunction,
    ) => {
        if (err instanceof ZodError)
            return res
                .status(400)
                .json({ error: "Invalid request", details: err.issues });
        next(err);
    },
);
app.use(errorHandler);
await connectDb();
await recoverPending();
app.listen(env.PORT, () => console.log(`LinkGraph listening on ${env.PORT}`));
