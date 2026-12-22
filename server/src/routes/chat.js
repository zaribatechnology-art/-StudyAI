import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { aiIsConfigured, parsePageRefs, streamChatText, friendlyAiError } from "../lib/groq.js";
import { sse } from "../util/sse.js";
import { toJson, fromJson } from "../util/json.js";
import { ensureAiBudget } from "../util/usage.js";

const router = Router();

const chatSchema = z.object({ message: z.string().min(1).max(2000) });

async function streamAiText(messages, userId, onPiece) {
  let acc = "";
  for await (const piece of streamChatText(messages, { userId })) {
    acc += piece;
    onPiece?.(piece);
  }
  return acc;
}

router.post("/books/:bookId/chat", requireAuth, async (req, res, next) => {
  try {
    const data = chatSchema.parse(req.body);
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

    // Keep the most RECENT messages (the last 12) so the model never loses
    // the tail of the conversation, then restore chronological order.
    const recent = await prisma.chatMessage.findMany({
      where: { userId: req.userId, bookId: book.id },
      orderBy: { createdAt: "desc" },
      take: 12,
    });
    const history = recent.reverse();

    const pages = fromJson(book.pages, []) || [];
    const chapters = fromJson(book.chapters, []) || [];
    const contentPages = pages.filter((p) => p.n >= (book.contentStartPage || 1));
    // Groq models have a 131K-token window — keep the whole conversation under it.
    const bookText = contentPages
      .map((p) => `=== PAGE ${p.n} ===\n${String(p.text || "").slice(0, 2500)}`)
      .join("\n\n")
      .slice(0, 300000);

    const subjectLine = book.subject
      ? `This is a "${book.subject}" course. Use its standard terminology and teach the way a ${book.subject} professor would.`
      : "";
    const chapterLine = chapters.length
      ? `Known topics/chapters of this book: ${chapters.map((c) => c.title).join(", ")}.`
      : "";

    const stream = sse(res);

    await prisma.chatMessage.create({
      data: { userId: req.userId, bookId: book.id, role: "user", content: data.message },
    });

    const messages = [
      {
        role: "system",
        content:
          `You are "StudyAI", a professor-like study tutor for the book "${book.title}". ${subjectLine}\n` +
          `${chapterLine}\n` +
          "The book's extracted text is supplied below with === PAGE markers (only the real study content, front matter is removed).\n" +
          "Answer the student's question using the book FIRST - explain clearly, step by step, like a great teacher. Always cite the exact pages you used.\n" +
          "If the question goes beyond the book (related topics, background, wider understanding), you MAY use general knowledge to fill in background knowledge, but clearly mark that part as (outside the book) so the student knows. Ground as much as possible in this book.\n" +
          "If you don't have enough material, say so honestly and suggest what to study.\n" +
          "End with an exact final line: PAGES: [12, 13] where the numbers are the exact pages you used (ranges like 20-23 allowed).\n\n" +
          bookText,
      },
      ...history
        .filter((m) => m.role === "user" || m.role === "model")
        .map((m) => ({
          role: m.role === "model" ? "assistant" : "user",
          content: String(m.content).slice(0, 3000),
        })),
      { role: "user", content: data.message },
    ];

    let fullAnswer = "";
    try {
      const finalText = await streamAiText(messages, req.userId, (piece) => {
        fullAnswer += piece;
        stream.send("token", { text: piece });
      });
      const pageRefs = parsePageRefs(finalText);

      await prisma.chatMessage.create({
        data: {
          userId: req.userId,
          bookId: book.id,
          role: "model",
          content: fullAnswer.replace(/\s*PAGES\s*:\s*\[[0-9,\s\-–—]+\]\s*$/i, "").trim(),
          pages: toJson(pageRefs.length ? pageRefs : [], null),
        },
      });

      stream.send("done", { pages: pageRefs });
      stream.end();
    } catch (err) {
      console.error("Chat error:", err);
      stream.send("error", { message: friendlyAiError(err) });
      stream.end();
    }
  } catch (err) {
    if (err.name === "ZodError") return res.status(400).json({ error: "Message is required" });
    next(err);
  }
});

router.get("/books/:bookId/messages", requireAuth, async (req, res, next) => {
  try {
    const book = await prisma.book.findFirst({
      where: { id: req.params.bookId, userId: req.userId },
    });
    if (!book) return res.status(404).json({ error: "Book not found" });
    const messages = await prisma.chatMessage.findMany({
      where: { userId: req.userId, bookId: book.id },
      orderBy: { createdAt: "asc" },
    });
    res.json({
      messages: messages.map((m) => ({ ...m, pages: fromJson(m.pages, []) || [] })),
    });
  } catch (err) {
    next(err);
  }
});

router.delete("/books/:bookId/messages", requireAuth, async (req, res, next) => {
  try {
    const book = await prisma.book.findFirst({
      where: { id: req.params.bookId, userId: req.userId },
    });
    if (!book) return res.status(404).json({ error: "Book not found" });
    await prisma.chatMessage.deleteMany({ where: { userId: req.userId, bookId: book.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
