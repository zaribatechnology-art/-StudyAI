import "dotenv/config";
import express from "express";
import cors from "cors";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// AI provider flakiness (timeouts, dropped streams) can surface as stray
// unhandled rejections inside the SDK's stream parsers. Log them but never
// let them take the whole server down.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});

import authRoutes from "./routes/auth.js";
import bookRoutes from "./routes/books.js";
import quizRoutes from "./routes/quizzes.js";
import resultRoutes from "./routes/results.js";
import chatRoutes from "./routes/chat.js";
import summaryRoutes from "./routes/summary.js";
import uploadRoutes from "./routes/upload.js";
import usageRoutes from "./routes/usage.js";

import { notFound, errorHandler } from "./middleware/error.js";

const app = express();

const origins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim());

app.use(cors({ origin: origins, credentials: true }));
app.use(express.json({ limit: "80mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.use("/api/auth", authRoutes);
app.use("/api", bookRoutes);
app.use("/api", quizRoutes);
app.use("/api", resultRoutes);
app.use("/api", chatRoutes);
app.use("/api", summaryRoutes);
app.use("/api", uploadRoutes);
app.use("/api", usageRoutes);

// In production the built frontend is served by this same Express process, so
// the app runs as ONE service with no CORS / env differences. In dev the Vite
// server runs separately (and proxies /api) so there is nothing to serve here.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.join(__dirname, "../../client/dist");

if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.use(notFound);
app.use(errorHandler);

const port = process.env.PORT || 5000;
app.listen(port, () => {
  console.log(`StudyAI server running on http://localhost:${port}`);
});

export default app;