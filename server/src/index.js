import "dotenv/config";
import express from "express";
import cors from "cors";
import { fileURLToPath } from "node:url";

if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
  throw new Error("Set DATABASE_URL and JWT_SECRET before starting StudyAI");
}
if (process.env.NODE_ENV === "production") {
  if (process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith("change-me")) {
    throw new Error("Set a random JWT_SECRET of at least 32 characters");
  }
  if (!process.env.GROQ_API_KEY?.trim()) throw new Error("Set GROQ_API_KEY for production");
  if (!process.env.CLIENT_ORIGIN?.trim()) throw new Error("Set CLIENT_ORIGIN to the Vercel origin");
}

import authRoutes from "./routes/auth.js";
import bookRoutes from "./routes/books.js";
import quizRoutes from "./routes/quizzes.js";
import resultRoutes from "./routes/results.js";
import chatRoutes from "./routes/chat.js";
import summaryRoutes from "./routes/summary.js";
import uploadRoutes from "./routes/upload.js";
import usageRoutes from "./routes/usage.js";

import { notFound, errorHandler } from "./middleware/error.js";
import { requireAuth } from "./middleware/auth.js";

const app = express();

const origins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean)
  .map((o) => new URL(o).origin);

app.use(cors({ origin: origins, maxAge: 600 }));
app.disable("x-powered-by");
app.use("/api/auth", express.json({ limit: "8kb" }));
app.post("/api/books", requireAuth, express.json({ limit: "80mb" }));
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.use("/api/auth", authRoutes);
app.use("/api", bookRoutes);
app.use("/api", quizRoutes);
app.use("/api", resultRoutes);
app.use("/api", chatRoutes);
app.use("/api", summaryRoutes);
app.use("/api", uploadRoutes);
app.use("/api", usageRoutes);

app.use(notFound);
app.use(errorHandler);

const port = process.env.PORT || 5000;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(port, () => {
    console.log(`StudyAI server running on http://localhost:${port}`);
  });
}

export default app;
