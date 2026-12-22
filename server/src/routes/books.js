import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { aiIsConfigured, detectStartAndChapters } from "../lib/groq.js";
import { toJson, fromJson } from "../util/json.js";
import { ensureAiBudget } from "../util/usage.js";

const router = Router();

const pageSchema = z.object({ n: z.number().int().min(1), text: z.string().max(100000) });

const createBookSchema = z.object({
  title: z.string().min(1).max(200),
  author: z.string().max(120).optional().nullable(),
  totalPages: z.number().int().min(1).max(5000).optional(),
  contentStartPage: z.number().int().min(1).default(1),
  coverDataUrl: z.string().max(3_500_000).optional().nullable(),
  coverColor: z.string().max(20).optional(),
  subject: z.string().max(200).optional().nullable(),
  pages: z.array(pageSchema).min(1).max(5000),
});

const patchBookSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  author: z.string().max(120).optional().nullable(),
  contentStartPage: z.number().int().min(1).optional(),
  subject: z.string().max(200).optional().nullable(),
  chapters: z.any().optional(),
});

function sanitizeBook(book, { full = false } = {}) {
  const pages = fromJson(book.pages, []) || [];
  const chapters = fromJson(book.chapters, null);
  const { pages: _p, chapters: _c, userId: _u, ...rest } = book;
  const out = { ...rest, chapters };
  out.totalPages = out.totalPages || (Array.isArray(pages) ? pages.length : 0);
  if (full) out.pages = pages;
  else out.pageCount = Array.isArray(pages) ? pages.length : 0;
  return out;
}

async function ownBook(req, res) {
  const book = await prisma.book.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!book) {
    res.status(404).json({ error: "Book not found" });
    return null;
  }
  return book;
}

router.post("/books", requireAuth, async (req, res, next) => {
  try {
    const data = createBookSchema.parse(req.body);
    const book = await prisma.book.create({
      data: {
        userId: req.userId,
        title: data.title,
        author: data.author ?? null,
        totalPages: data.totalPages || data.pages.length,
        contentStartPage: data.contentStartPage,
        coverDataUrl: data.coverDataUrl ?? null,
        coverColor: data.coverColor ?? "#6366f1",
        subject: data.subject ?? null,
        pages: toJson(data.pages, "[]"),
      },
    });
    res.status(201).json({ book: sanitizeBook(book, { full: true }) });
  } catch (err) {
    if (err.name === "ZodError")
      return res.status(400).json({ error: err.issues?.[0]?.message || "Invalid input" });
    next(err);
  }
});

router.get("/books", requireAuth, async (req, res, next) => {
  try {
    const books = await prisma.book.findMany({
      where: { userId: req.userId },
      orderBy: { createdAt: "desc" },
    });
    res.json({ books: books.map((b) => sanitizeBook(b)) });
  } catch (err) {
    next(err);
  }
});

router.get("/books/:id", requireAuth, async (req, res, next) => {
  try {
    const book = await ownBook(req, res);
    if (!book) return;
    res.json({ book: sanitizeBook(book, { full: true }) });
  } catch (err) {
    next(err);
  }
});

router.patch("/books/:id", requireAuth, async (req, res, next) => {
  try {
    const book = await ownBook(req, res);
    if (!book) return;
    const data = patchBookSchema.parse(req.body);
    const patch = {};
    if (data.title !== undefined) patch.title = data.title;
    if (data.author !== undefined) patch.author = data.author;
    if (data.contentStartPage !== undefined) patch.contentStartPage = data.contentStartPage;
    if (data.subject !== undefined) patch.subject = data.subject || null;
    if (data.chapters !== undefined) patch.chapters = toJson(data.chapters, null);
    const updated = await prisma.book.update({ where: { id: book.id }, data: patch });
    res.json({ book: sanitizeBook(updated, { full: true }) });
  } catch (err) {
    if (err.name === "ZodError") return res.status(400).json({ error: "Invalid input" });
    next(err);
  }
});

router.delete("/books/:id", requireAuth, async (req, res, next) => {
  try {
    const book = await ownBook(req, res);
    if (!book) return;
    await prisma.book.delete({ where: { id: book.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post("/books/:id/analyze", requireAuth, async (req, res, next) => {
  try {
    const book = await ownBook(req, res);
    if (!book) return;
    if (!aiIsConfigured()) {
      return res.status(503).json({
        error:
          "The AI isn't available right now. You can still set the start page manually and try the AI again in a little while.",
      });
    }
    try {
      ensureAiBudget(req.userId);
    } catch (err) {
      return res.status(429).json({ error: err.message });
    }
    // book.pages is stored as a JSON string — parse before sampling, otherwise
    // the analyzer always receives an empty page list.
    const samplePages = (fromJson(book.pages, []) || [])
      .slice(0, 30)
      .map((p) => ({ n: p.n, text: String(p.text || "").slice(0, 3500) }));

    if (!samplePages.some((p) => String(p.text || "").trim())) {
      return res.status(400).json({
        error:
          "No readable text was extracted from this book, so the AI can't analyze it yet. Re-upload it as selectable text or photos of the pages.",
      });
    }

    const result = await detectStartAndChapters(samplePages, { userId: req.userId });
    const currentChapters = fromJson(book.chapters, []) || [];
    const allPages = Array.isArray(book.pages) ? book.pages : [];
    const maxPage = Math.max(...allPages.map((p) => Number(p.n) || 0), book.totalPages || 1);
    // Clamp AI page guesses to the real page set so they can never exceed the book.
    const clampChapter = (c) => {
      const rawStart = Number(c.startPage);
      const rawEnd = Number(c.endPage);
      if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) return null;
      if (rawStart > maxPage || rawEnd < 1) return null; // entirely outside the book
      const sp = Math.max(1, Math.min(rawStart, maxPage));
      const ep = Math.min(maxPage, Math.max(sp, rawEnd));
      return { title: String(c.title).slice(0, 200), startPage: sp, endPage: ep };
    };
    const detectedStart = Number(result.contentStartsAtPage) || 0;
    // If the model points past the last real page its guess is untrustworthy — start at 1.
    const contentStart =
      detectedStart > maxPage ? 1 : Math.max(1, Math.min(detectedStart || 1, maxPage));
    const chaptersArr =
      Array.isArray(result.chapters) && result.chapters.length
        ? result.chapters.map(clampChapter).filter(Boolean)
        : currentChapters;
    const updated = await prisma.book.update({
      where: { id: book.id },
      data: {
        title: result.title || book.title,
        author: result.author || book.author,
        contentStartPage: contentStart || book.contentStartPage || 1,
        chapters: toJson(chaptersArr, book.chapters),
        initialized: true,
      },
    });
    res.json({ book: sanitizeBook(updated, { full: true }) });
  } catch (err) {
    if (err.message?.includes("API_KEY") || err.message?.includes("not configure")) {
      return res.status(503).json({ error: err.message });
    }
    next(err);
  }
});

export default router;
