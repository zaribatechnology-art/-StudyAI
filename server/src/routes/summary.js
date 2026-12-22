import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { aiIsConfigured, generateSummary } from "../lib/groq.js";
import { fromJson } from "../util/json.js";
import { ensureAiBudget } from "../util/usage.js";

const router = Router();

const summarySchema = z.object({
  startPage: z.number().int().min(1).optional(),
  endPage: z.number().int().min(1).optional(),
});

router.post("/books/:bookId/summary", requireAuth, async (req, res, next) => {
  try {
    const data = summarySchema.parse(req.body ?? {});
    const book = await prisma.book.findFirst({
      where: { id: req.params.bookId, userId: req.userId },
    });
    if (!book) return res.status(404).json({ error: "Book not found" });
    if (!aiIsConfigured()) {
      return res
        .status(503)
        .json({ error: "The AI isn't available right now. Please try again in a little while." });
    }
    try {
      ensureAiBudget(req.userId);
    } catch (err) {
      return res.status(429).json({ error: err.message });
    }

    const allPages = (fromJson(book.pages, []) || []).filter((p) => p && Number(p.n) >= 1);
    let selected = allPages;
    if (data.startPage && data.endPage) {
      const lo = Math.min(data.startPage, data.endPage);
      const hi = Math.max(data.startPage, data.endPage);
      selected = allPages.filter((p) => p.n >= lo && p.n <= hi);
    } else {
      selected = allPages.filter((p) => p.n >= (book.contentStartPage || 1));
    }
    selected = selected.sort((a, b) => a.n - b.n);

    if (!selected.length) {
      return res.status(400).json({
        error:
          "No readable text found in this page range. Try a wider range or re-upload the book.",
      });
    }

    const result = await generateSummary(selected, {
      subject: book.subject,
      chapters: fromJson(book.chapters, []) || [],
      userId: req.userId,
    });
    res.json(result);
  } catch (err) {
    if (err.name === "ZodError") return res.status(400).json({ error: "Invalid input" });
    next(err);
  }
});

export default router;
