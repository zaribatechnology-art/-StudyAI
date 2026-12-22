import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import {
  aiIsConfigured,
  streamQuiz,
  questionKey,
  isRetryableError,
  friendlyAiError,
} from "../lib/groq.js";
import { sse } from "../util/sse.js";
import { toJson, fromJson } from "../util/json.js";
import { ensureAiBudget } from "../util/usage.js";

const router = Router();

const VALID_TYPES = ["multiple_choice", "true_false", "fill_blank", "short_answer"];
const VALID_DIFFICULTIES = ["easy", "medium", "hard"];

const createQuizSchema = z.object({
  startPage: z.number().int().min(1).optional(),
  endPage: z.number().int().min(1).optional(),
  count: z.number().int().min(5).max(100),
  types: z.array(z.enum(VALID_TYPES)).min(1).max(4),
  difficulty: z.enum(VALID_DIFFICULTIES),
  subject: z.string().max(200).optional().nullable(),
  topics: z.array(z.string().max(200)).max(50).optional(),
  timerMin: z.number().int().min(1).max(180).optional().nullable(),
});

/** Pick the content pages the quiz should study, skipping cover/author/TOC junk. */
function contentWindow(book, data) {
  const parsedPages = (fromJson(book.pages, []) || []).filter((p) => p.n >= 1);
  const maxPage = Math.max.apply(null, parsedPages.map((p) => p.n).concat(book.totalPages || 1));
  const contentStart = Math.min(Math.max(book.contentStartPage || 1, 1), maxPage);

  let startPage = data.startPage;
  let endPage = data.endPage;

  // No explicit range → study from where the real content begins to the last page.
  if (startPage === undefined && endPage === undefined) {
    startPage = contentStart;
    endPage = maxPage;
  } else {
    startPage = startPage ?? contentStart;
    endPage = endPage ?? maxPage;
  }

  startPage = Math.max(1, Math.min(startPage, maxPage));
  endPage = Math.max(startPage, Math.min(endPage, maxPage));

  let pages = parsedPages
    .filter((p) => p.n >= startPage && p.n <= endPage)
    .sort((a, b) => a.n - b.n);

  // Normalize detected chapters against the real page set so AI page guesses that
  // fall outside the book (e.g. "starts on page 30" on a 12-page upload) never break things.
  const chapters = (fromJson(book.chapters, []) || [])
    .filter(
      (c) =>
        c &&
        typeof c.title === "string" &&
        c.title &&
        Number.isFinite(Number(c.startPage)) &&
        Number.isFinite(Number(c.endPage)),
    )
    .map((c) => ({
      title: String(c.title).trim().slice(0, 200),
      startPage: Math.max(Number(c.startPage), 1),
      endPage: Math.min(Number(c.endPage), maxPage),
    }))
    .filter((c) => c.startPage <= maxPage && c.endPage >= 1 && c.startPage <= c.endPage);

  // Optional per-topic selection: keep only pages inside the chosen chapter ranges.
  if (Array.isArray(data.topics) && data.topics.length && chapters.length) {
    const wanted = new Set(data.topics.map((t) => String(t).trim().toLowerCase()));
    const included = chapters.filter((c) => wanted.has(String(c.title).trim().toLowerCase()));
    if (included.length) {
      const filtered = pages.filter((p) =>
        included.some((c) => p.n >= c.startPage && p.n <= c.endPage),
      );
      if (filtered.length) pages = filtered; // only restrict when the topic actually maps to real pages
    }
  }

  const topicHints = chapters
    .filter(
      (c) => !Array.isArray(data.topics) || !data.topics.length || data.topics.includes(c.title),
    )
    .map((c) => `${c.title} (pages ${c.startPage}-${c.endPage})`);

  return { pages, startPage, endPage, maxPage, contentStart, chapters, topicHints };
}

router.post("/books/:bookId/quizzes", requireAuth, async (req, res, next) => {
  try {
    const book = await prisma.book.findFirst({
      where: { id: req.params.bookId, userId: req.userId },
    });
    if (!book) return res.status(404).json({ error: "Book not found" });

    const data = createQuizSchema.parse(req.body);
    const win = contentWindow(book, data);
    if (win.pages.length === 0 && (data.startPage !== undefined || data.endPage !== undefined)) {
      return res.status(400).json({
        error: `Pages must be within 1-${win.maxPage} and startPage <= endPage. Leave the range empty to study the whole book automatically.`,
      });
    }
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

    const subject = (data.subject || book.subject || "").trim().slice(0, 200) || null;
    const quiz = await prisma.quiz.create({
      data: {
        bookId: book.id,
        startPage: win.startPage,
        endPage: win.endPage,
        count: data.count,
        types: data.types.join(","),
        difficulty: data.difficulty,
        subject,
        topics: toJson(data.topics && data.topics.length ? data.topics : [], "[]"),
        timerMin: data.timerMin ?? null,
        title: `${book.title} — ${subject ? subject + " · " : ""}${data.count} questions`,
      },
    });
    res.status(201).json({ quiz: sanitizeQuiz(quiz) });
  } catch (err) {
    if (err.name === "ZodError")
      return res.status(400).json({ error: err.issues?.[0]?.message || "Invalid input" });
    next(err);
  }
});

function splitPagesByCharacters(selected, targetChunks) {
  if (!selected.length) return [];
  const totalChars = selected.reduce((s, p) => s + (p.text || "").length, 0);
  const budget = totalChars / targetChunks;
  const chunks = [];
  let cur = [];
  let acc = 0;
  for (const p of selected) {
    cur.push(p);
    acc += (p.text || "").length;
    if (acc >= budget && chunks.length < targetChunks - 1) {
      chunks.push(cur);
      cur = [];
      acc = 0;
    }
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

async function getOwnQuiz(req, res) {
  const quiz = await prisma.quiz.findUnique({
    where: { id: req.params.id },
    include: { book: { select: { id: true, title: true, userId: true } } },
  });
  if (!quiz || quiz.book.userId !== req.userId) {
    res.status(404).json({ error: "Quiz not found" });
    return null;
  }
  return quiz;
}

function sanitizeQuiz(quiz) {
  if (!quiz) return quiz;
  const { book, ...rest } = quiz;
  return {
    ...rest,
    book,
    questions: fromJson(quiz.questions, null),
    topics: quiz.topics !== undefined ? fromJson(quiz.topics, []) || [] : undefined,
  };
}

function splitPagesByChapters(selected, chapters) {
  if (!chapters.length) return null;
  const chunks = [];
  for (const c of chapters) {
    const span = selected.filter((p) => p.n >= c.startPage && p.n <= c.endPage);
    if (span.length) chunks.push(span);
  }
  // pages that fell outside any chapter still need to be included
  const inside = new Set(chunks.flat().map((p) => p.n));
  const outside = selected.filter((p) => !inside.has(p.n));
  if (outside.length) chunks.push(outside);
  return chunks.length ? chunks : null;
}

router.get("/books/:bookId/quizzes", requireAuth, async (req, res, next) => {
  try {
    const book = await prisma.book.findFirst({
      where: { id: req.params.bookId, userId: req.userId },
    });
    if (!book) return res.status(404).json({ error: "Book not found" });
    const quizzes = await prisma.quiz.findMany({
      where: { bookId: book.id },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { results: true } } },
    });
    res.json({ quizzes: quizzes.map(sanitizeQuiz) });
  } catch (err) {
    next(err);
  }
});

router.get("/quizzes/:id", requireAuth, async (req, res, next) => {
  try {
    const quiz = await getOwnQuiz(req, res);
    if (!quiz) return;
    res.json({ quiz: sanitizeQuiz(quiz) });
  } catch (err) {
    next(err);
  }
});

router.delete("/quizzes/:id", requireAuth, async (req, res, next) => {
  try {
    const quiz = await getOwnQuiz(req, res);
    if (!quiz) return;
    await prisma.quiz.delete({ where: { id: quiz.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/**
 * Resets a hard-failed quiz to "pending" so the events stream regenerates it.
 * (Transient failures already stay "pending" and just reconnect.)
 */
router.post("/quizzes/:id/retry", requireAuth, async (req, res, next) => {
  try {
    const quiz = await getOwnQuiz(req, res);
    if (!quiz) return;
    if (quiz.status === "done") return res.json({ quiz: sanitizeQuiz(quiz) });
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
    const updated = await prisma.quiz.update({
      where: { id: quiz.id },
      data: { status: "pending", error: null },
    });
    res.json({ quiz: sanitizeQuiz({ ...quiz, ...updated }) });
  } catch (err) {
    next(err);
  }
});

/**
 * SSE endpoint: generates questions live (streaming) and re-emits them to the
 * connected client as EventSource "question" events, with a final "done" event.
 */
router.get("/quizzes/:id/events", requireAuth, async (req, res, next) => {
  try {
    const owned = await getOwnQuiz(req, res);
    if (!owned) return;
    const book = await prisma.book.findUnique({ where: { id: owned.bookId } });
    if (!book) return res.status(404).json({ error: "Book not found" });
    const quiz = { ...owned, book };
    const stream = sse(res);

    if (quiz.status === "done" && Array.isArray(fromJson(quiz.questions, null))) {
      const qs = fromJson(quiz.questions, []) || [];
      stream.send("done", { quizId: quiz.id, count: qs.length });
      return stream.end();
    }
    if (quiz.status === "failed") {
      const err = new Error(quiz.error || "Generation failed");
      stream.send("error", { message: friendlyAiError(err), retryable: isRetryableError(err) });
      return stream.end();
    }

    await generateInto(quiz, stream, owned.book.userId);
  } catch (err) {
    next(err);
  }
});

async function generateInto(quiz, stream, userId = null) {
  try {
    const book = quiz.book;
    const win = contentWindow(book, {
      startPage: quiz.startPage,
      endPage: quiz.endPage,
      topics: fromJson(quiz.topics, []) || [],
    });
    const selected = win.pages;

    if (!selected.length) {
      stream.send("error", {
        message: "No readable text found. Re-upload the book or widen the page range.",
      });
      stream.end();
      return;
    }

    const types = quiz.types.split(",").filter(Boolean);
    const difficulty = quiz.difficulty || "medium";
    const subject = quiz.subject || book.subject;
    const target = Math.min(quiz.count, 100);

    stream.send("status", {
      phase: "preparing",
      total: target,
      done: 0,
      startPage: win.startPage,
      endPage: win.endPage,
    });

    // Group by detected chapters first (one chunk per topic), then fall back to
    // character budgeting so each chunk feeds the "professor" a coherent section.
    let chunkGroups = win.chapters.length ? splitPagesByChapters(selected, win.chapters) : null;
    if (!chunkGroups) {
      chunkGroups = splitPagesByCharacters(
        selected,
        Math.min(4, Math.max(1, Math.ceil(target / 15))),
      );
    }
    // A single topic can be huge — sub-split each chapter group by characters when needed.
    const chunks = [];
    for (const group of chunkGroups) {
      const pieces = splitPagesByCharacters(
        group,
        Math.min(3, Math.max(1, Math.ceil(target / 20) || 1)),
      );
      chunks.push(...pieces);
    }

    const fullText = selected
      .map((p) => `=== PAGE ${p.n} ===\n${p.text || ""}`)
      .join("\n\n")
      .slice(0, 260000);

    const emitted = [];
    const seen = new Map();
    let lastPersist = 0;

    const persist = async () => {
      if (emitted.length === lastPersist) return;
      lastPersist = emitted.length;
      await prisma.quiz.update({
        where: { id: quiz.id },
        data: { questions: toJson(emitted, "[]") },
      });
    };

    const absorb = (raw) => {
      const key = questionKey(raw);
      if (seen.has(key)) return;
      if (!raw.stem) return;
      seen.set(key, raw);
      raw.id = emitted.length + 1;
      emitted.push(raw);
      stream.send("question", raw);
      stream.send("status", { phase: "generating", total: target, done: emitted.length });
    };

    const perChunk = Math.max(1, Math.ceil(target / chunks.length));
    const blacklist = [];
    const topicHints = win.topicHints;

    for (let i = 0; i < chunks.length && emitted.length < target; i++) {
      const text = chunks[i].map((p) => `=== PAGE ${p.n} ===\n${p.text || ""}`).join("\n\n");
      const requested = Math.min(perChunk, target - emitted.length);
      for await (const raw of streamQuiz(text, {
        requested,
        types,
        difficulty,
        subject,
        topicHints,
        blacklist,
        userId,
      })) {
        if (emitted.length >= target) break;
        absorb(raw);
        if (emitted.length % 5 === 0) await persist();
      }
      if (emitted.length >= target) break;
    }

    // Silent background retry for any missing questions
    for (let attempt = 0; attempt < 2 && emitted.length < target; attempt++) {
      const missing = target - emitted.length;
      const blacklistNow = emitted.slice(-60).map((q) => q.stem);
      for await (const raw of streamQuiz(fullText, {
        requested: missing,
        types,
        difficulty,
        subject,
        topicHints,
        blacklist: blacklistNow,
        userId,
      })) {
        if (emitted.length >= target) break;
        absorb(raw);
        if (emitted.length % 5 === 0) await persist();
      }
    }

    if (!emitted.length) {
      await prisma.quiz.update({
        where: { id: quiz.id },
        data: {
          status: "failed",
          error: "The AI could not generate any valid questions from this material.",
        },
      });
      stream.send("error", {
        message:
          "The AI could not generate any valid questions. Try a different subject or page range.",
      });
      return stream.end();
    }

    const final = emitted.slice(0, target);
    await prisma.quiz.update({
      where: { id: quiz.id },
      data: { status: "done", questions: toJson(final, "[]") },
    });
    stream.send("done", { quizId: quiz.id, count: final.length });
    stream.end();
  } catch (err) {
    console.error("Quiz generation error:", err);
    // Only a genuine outage leaves the quiz retryable — a spent daily
    // allowance or a hard failure must surface immediately, not loop.
    const transient = isRetryableError(err);
    try {
      await prisma.quiz.update({
        where: { id: quiz.id },
        // A transient outage (503) should leave the quiz retryable —
        // re-opening the events stream will restart generation later.
        data: { status: transient ? "pending" : "failed", error: err.message || "Unknown error" },
      });
    } catch {
      /* ignore */
    }
    stream.send("error", { message: friendlyAiError(err), retryable: transient });
    stream.end();
  }
}

export default router;
