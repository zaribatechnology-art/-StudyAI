import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { toJson, fromJson } from "../util/json.js";

const router = Router();

const createResultSchema = z.object({
  quizId: z.string().optional().nullable(),
  bookId: z.string().optional().nullable(),
  score: z.number().int().min(0),
  total: z.number().int().min(1),
  answers: z.any(),
  wrongIds: z.array(z.number().int().min(0)).optional().default([]),
  timeTaken: z.number().int().min(0).optional().nullable(),
});

router.post("/results", requireAuth, async (req, res, next) => {
  try {
    const data = createResultSchema.parse(req.body);
    let bookId = data.bookId;
    let quiz = null;

    if (data.quizId) {
      quiz = await prisma.quiz.findUnique({ where: { id: data.quizId }, include: { book: true } });
      if (!quiz) return res.status(404).json({ error: "Quiz not found" });
      if (quiz.book.userId !== req.userId) return res.status(403).json({ error: "Forbidden" });
      bookId = bookId || quiz.bookId || quiz.book?.id;
    }

    const percentage = Math.round((data.score / data.total) * 10000) / 100;

    const result = await prisma.quizResult.create({
      data: {
        userId: req.userId,
        quizId: data.quizId || null,
        bookId: bookId || null,
        score: data.score,
        total: data.total,
        percentage,
        answers: toJson(data.answers ?? {}, "{}"),
        wrongIds: toJson(data.wrongIds ?? [], "[]"),
        timeTaken: data.timeTaken ?? null,
      },
    });
    res.status(201).json({ result });
  } catch (err) {
    if (err.name === "ZodError") return res.status(400).json({ error: "Invalid input" });
    next(err);
  }
});

router.get("/results", requireAuth, async (req, res, next) => {
  try {
    const { bookId } = req.query;
    const results = await prisma.quizResult.findMany({
      where: { userId: req.userId, ...(bookId ? { bookId: String(bookId) } : {}) },
      orderBy: { createdAt: "desc" },
      include: {
        book: { select: { id: true, title: true, coverDataUrl: true, coverColor: true, totalPages: true } },
        quiz: { select: { id: true, startPage: true, endPage: true, count: true, types: true, difficulty: true, questions: true } },
      },
      take: 200,
    });
    res.json({ results: results.map(sanitizeResult) });
  } catch (err) {
    next(err);
  }
});

function sanitizeResult(r) {
  const { quiz, ...rest } = r;
  return {
    ...rest,
    answers: fromJson(r.answers, {}) || {},
    wrongIds: fromJson(r.wrongIds, []) || [],
    quiz: quiz
      ? { ...quiz, questions: fromJson(quiz.questions, null) }
      : null,
  };
}

router.get("/results/:id", requireAuth, async (req, res, next) => {
  try {
    const result = await prisma.quizResult.findFirst({
      where: { id: req.params.id, userId: req.userId },
      include: {
        book: { select: { id: true, title: true, coverDataUrl: true, coverColor: true } },
        quiz: {
          include: {
            book: { select: { id: true, title: true, userId: true } },
          },
        },
      },
    });
    if (!result) return res.status(404).json({ error: "Result not found" });
    res.json({ result: sanitizeResult(result) });
  } catch (err) {
    next(err);
  }
});

router.get("/results/stats/overview", requireAuth, async (req, res, next) => {
  try {
    const results = await prisma.quizResult.findMany({
      where: { userId: req.userId },
      orderBy: { createdAt: "asc" },
      include: {
        quiz: { include: { book: true } },
        book: { select: { id: true, title: true, chapters: true, totalPages: true } },
      },
      take: 400,
    });

    const timeline = results.slice(-20).map((r) => ({
      id: r.id,
      score: r.score,
      total: r.total,
      percentage: r.percentage,
      createdAt: r.createdAt,
      title: r.book?.title || "Quiz",
    }));

    const byBook = {};
    for (const r of results) {
      const key = r.book?.id || "unknown";
      if (!byBook[key]) {
        byBook[key] = { id: key, title: r.book?.title || "Untitled", count: 0, totalScore: 0, totalPct: 0 };
      }
      byBook[key].count += 1;
      byBook[key].totalScore += r.score;
      byBook[key].totalPct += r.percentage;
    }
    const perBook = Object.values(byBook)
      .map((b) => ({
        ...b,
        avgPercentage: Math.round((b.totalPct / b.count) * 100) / 100,
        avgScore: Math.round((b.totalScore / b.count) * 100) / 100,
      }))
      .sort((a, b) => b.avgPercentage - a.avgPercentage);

    // map wrong answers to chapters to surface weak topics
    const weakChapters = [];
    for (const r of results) {
      const book = r.book;
      const chapters = fromJson(book?.chapters, []) || [];
      const questions = fromJson(r.quiz?.questions, null) || [];
      if (!book || !chapters.length || !questions.length) continue;
      for (const idx of fromJson(r.wrongIds, []) || []) {
        const q = questions[idx];
        if (!q || !Number.isFinite(Number(q.page))) continue;
        const page = Number(q.page);
        let chapter = "Unknown";
        for (const c of chapters) {
          if (page >= c.startPage && page <= c.endPage) {
            chapter = c.title;
            break;
          }
        }
        const found = weakChapters.find((w) => w.title === chapter && w.bookId === book.id);
        if (found) found.wrong++;
        else weakChapters.push({ bookId: book.id, title: chapter, wrong: 1 });
      }
    }
    const topWeak = weakChapters.sort((a, b) => b.wrong - a.wrong).slice(0, 8);

    const total = results.length;
    const avgPercentage = total ? Math.round((results.reduce((s, r) => s + r.percentage, 0) / total) * 100) / 100 : 0;
    const best = total ? Math.max(...results.map((r) => r.percentage)) : 0;
    const totalScore = results.reduce((s, r) => s + r.score, 0);
    const totalQuestions = results.reduce((s, r) => s + r.total, 0);

    res.json({
      attempts: total,
      avgPercentage,
      best,
      totalScore,
      totalQuestions,
      timeline,
      perBook,
      topWeak,
      recent: results.slice(-5).reverse().map((r) => ({
        id: r.id,
        title: r.book?.title || "Quiz",
        percentage: r.percentage,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;