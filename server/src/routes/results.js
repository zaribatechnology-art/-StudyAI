import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { toJson, fromJson } from "../util/json.js";

const router = Router();

const createResultSchema = z.object({
  quizId: z.string().min(1),
  bookId: z.string().optional().nullable(),
  answers: z.record(
    z.string().regex(/^(0|[1-9]\d*)$/),
    z.union([z.number().int().min(0), z.string().max(10000)]),
  ),
  indices: z.array(z.number().int().min(0)).min(1).max(100).optional(),
  timeTaken: z.number().int().min(0).optional().nullable(),
});

router.post("/results", requireAuth, async (req, res, next) => {
  try {
    const data = createResultSchema.parse(req.body);
    const quiz = await prisma.quiz.findFirst({
      where: { id: data.quizId, book: { userId: req.userId } },
    });
    if (!quiz) return res.status(404).json({ error: "Quiz not found" });
    if (data.bookId && data.bookId !== quiz.bookId) {
      return res.status(400).json({ error: "Book does not match quiz" });
    }
    const questions = fromJson(quiz.questions, []);
    if (quiz.status !== "done" || !questions?.length) {
      return res.status(409).json({ error: "Quiz is not ready" });
    }
    const indices = data.indices ?? questions.map((_, i) => i);
    const total = indices.length;
    if (
      new Set(indices).size !== total ||
      indices.some((i) => !questions[i]) ||
      Object.keys(data.answers).some((i) => Number(i) >= total)
    ) {
      return res.status(400).json({ error: "Invalid question selection" });
    }
    const wrongIds = [];
    indices.forEach((index, i) => {
      const q = questions[index];
      const value = data.answers[i];
      const answer = typeof value === "number" ? q.options?.[value] : value;
      if (
        !answer?.trim() ||
        answer.trim().toLowerCase() !== String(q.answer).trim().toLowerCase()
      ) {
        wrongIds.push(i);
      }
    });
    const score = total - wrongIds.length;
    const percentage = Math.round((score / total) * 10000) / 100;

    const result = await prisma.quizResult.create({
      data: {
        userId: req.userId,
        quizId: quiz.id,
        bookId: quiz.bookId,
        score,
        total,
        percentage,
        answers: toJson({ values: data.answers, indices }, "{}"),
        wrongIds: toJson(wrongIds, "[]"),
        timeTaken: data.timeTaken ?? null,
      },
    });
    res.status(201).json({ result: sanitizeResult(result) });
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
        book: {
          select: { id: true, title: true, coverDataUrl: true, coverColor: true, totalPages: true },
        },
        quiz: {
          select: {
            id: true,
            startPage: true,
            endPage: true,
            count: true,
            types: true,
            difficulty: true,
            subject: true,
            topics: true,
            timerMin: true,
            questions: true,
          },
        },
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
  const stored = fromJson(r.answers, {}) || {};
  const all = fromJson(quiz?.questions, null);
  const indices = Array.isArray(stored.indices) ? stored.indices : null;
  const questions = indices && all ? indices.map((i) => all[i]) : all;
  return {
    ...rest,
    indices,
    answers: indices ? stored.values : stored,
    wrongIds: fromJson(r.wrongIds, []) || [],
    quiz: quiz
      ? {
          ...quiz,
          questions,
          topics: fromJson(quiz.topics, []) || [],
        }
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
      orderBy: { createdAt: "desc" },
      include: {
        quiz: { select: { questions: true } },
        book: { select: { id: true, title: true, chapters: true, totalPages: true } },
      },
      take: 400,
    });

    results.reverse();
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
        byBook[key] = {
          id: key,
          title: r.book?.title || "Untitled",
          count: 0,
          totalScore: 0,
          totalPct: 0,
        };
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
      const questions = sanitizeResult(r).quiz?.questions || [];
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
    const avgPercentage = total
      ? Math.round((results.reduce((s, r) => s + r.percentage, 0) / total) * 100) / 100
      : 0;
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
      recent: results
        .slice(-5)
        .reverse()
        .map((r) => ({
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
