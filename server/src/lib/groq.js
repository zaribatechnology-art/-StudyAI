import Groq from "groq-sdk";
import { trackAiCall, ensureAiBudget } from "../util/usage.js";

export function aiIsConfigured() {
  return Boolean(process.env.GROQ_API_KEY);
}

const DEFAULT_MODEL = "openai/gpt-oss-20b";
const TEMPERATURE = 0.4;

let _client = null;
function groq() {
  if (!_client) _client = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return _client;
}

function modelName() {
  return process.env.GROQ_MODEL || DEFAULT_MODEL;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Flattens an SDK/API error into a single testable string. */
function errText(err) {
  if (!err) return "";
  const nested = err.error?.error?.message || err.error?.message || "";
  return [err.message, err.status, nested].filter(Boolean).join(" ");
}

const NETWORK_RE =
  /(fetch failed|failed to fetch|fetch error|network error|load failed|offline|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ENOTFOUND|ENETUNREACH|ETIMEDOUT|getaddrinfo|socket hang up|self.signed|typeerror|undici|aggregateerror)/i;

const TRANSIENT_RE =
  /(5(?:0\d|29)|\b429\b|rate.?limit|too many requests|overloaded|temporar(?:y|ily)|service unavailable|try again later|timeout|fetch failed|failed to fetch|network|EAI_AGAIN|ECONN|ENOTFOUND|ENETUNREACH|ETIMEDOUT|getaddrinfo|socket hang up|aborted)/i;

/** Failures that retrying can never fix: bad key, unknown model, oversize prompt. */
const FATAL_RE =
  /(401|403|api key|unauthorized|forbidden|invalid_request_error|model.*(not found|does not exist)|decommissioned|maximum context|context_length|too many tokens|prompt is too long)/i;

const NO_INTERNET_MESSAGE =
  "No internet connection detected. Check your internet connection and try again.";

/** Failures that retrying can never fix (bad key, unknown model, oversize prompt). */
export function isFatalError(err) {
  const msg = errText(err);
  return FATAL_RE.test(msg);
}

export function isTransientError(err) {
  if (isFatalError(err)) return false;
  const msg = errText(err);
  return TRANSIENT_RE.test(msg) || NETWORK_RE.test(msg);
}
export { isFatalError as isQuotaError };

/** Transient enough to retry, but never a hard provider failure. */
export function isRetryableError(err) {
  return isTransientError(err);
}

/**
 * Turns raw provider errors into plain-language messages users can understand.
 */
export function friendlyAiError(err) {
  const message = errText(err);
  if (NETWORK_RE.test(message)) return NO_INTERNET_MESSAGE;

  if (/(401|403|api key|unauthorized|forbidden)/i.test(message)) {
    return "The AI isn't configured on this server yet. Set the Groq API key and try again.";
  }

  if (/429|too many requests|rate.?limit|limit reached/i.test(message)) {
    return "The AI service is getting a lot of requests right now. Wait about a minute and try again.";
  }

  if (/(maximum context|context_length|too many tokens|prompt is too long)/i.test(message)) {
    return "That request was too large for the AI to process. Try a smaller page range.";
  }

  if (/(model.*(not found|does not exist)|decommissioned|invalid_request)/i.test(message)) {
    return "The AI model is unavailable right now. Please try again later.";
  }

  const isBusy =
    /(503|502|500|high demand|overloaded|temporar|unavailable|failed to parse stream|retry.*later|busy)/i.test(
      message,
    );
  if (isBusy) {
    return "The AI service is busy right now. We'll retry automatically — you can also tap Retry to try again.";
  }

  // Never leak raw SDK/developer text to users.
  if (/groqsdk|typeerror|cannot read|undefined is not|at \s*\w+\.?\w* \(/i.test(message)) {
    return "Something went wrong while talking to the AI. Please try again in a moment.";
  }
  return message || "Something went wrong. Please try again.";
}

function backoff(attempt, base = 3500) {
  return sleep(base * Math.pow(2, attempt) + Math.floor(Math.random() * 1000));
}

/**
 * Streams a chat completion. Groq's OpenAI-compatible API returns SSE deltas;
 * we yield each content piece as it lands. Rate limits (429) are transient on
 * Groq, so they get the same backoff treatment as network blips.
 */
async function* streamMessages(messages, { label = "groq", retries = 4, userId = null } = {}) {
  ensureAiBudget(userId);
  for (let attempt = 0; attempt < retries; attempt++) {
    let started = false;
    try {
      const stream = await groq().chat.completions.create({
        model: modelName(),
        messages,
        stream: true,
        temperature: TEMPERATURE,
      });
      trackAiCall(userId);
      for await (const chunk of stream) {
        const piece = (chunk && chunk.choices && chunk.choices[0]?.delta?.content) || "";
        if (!piece) continue;
        started = true;
        yield piece;
      }
      return;
    } catch (err) {
      if (!isRetryableError(err) || started || attempt === retries - 1) throw err;
      console.warn(
        `[groq] ${label} transient error, retrying (attempt ${attempt + 1}/${retries - 1}): ${errText(err)}`,
      );
      await backoff(attempt);
    }
  }
}

async function* streamText(prompt, { label = "groq", retries = 4, userId = null } = {}) {
  yield* streamMessages([{ role: "user", content: prompt }], { label, retries, userId });
}

async function completeText(prompt, { label = "groq", retries = 3, userId = null } = {}) {
  ensureAiBudget(userId);
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const result = await groq().chat.completions.create({
        model: modelName(),
        messages: [{ role: "user", content: prompt }],
        temperature: TEMPERATURE,
      });
      trackAiCall(userId);
      return result?.choices?.[0]?.message?.content ?? "";
    } catch (err) {
      if (!isRetryableError(err) || attempt === retries - 1) throw err;
      console.warn(
        `[groq] ${label} transient error, retrying (attempt ${attempt + 1}/${retries - 1}): ${errText(err)}`,
      );
      await backoff(attempt);
    }
  }
  return "";
}

/**
 * Streams a chat answer. `messages` is an OpenAI-shaped array
 * ({ role: "system" | "user" | "assistant", content }).
 */
export async function* streamChatText(
  messages,
  { label = "chat", retries = 4, userId = null } = {},
) {
  yield* streamMessages(messages, { label, retries, userId });
}

/* ----------------------------- JSON helpers ----------------------------- */

function stripCodeFence(s) {
  return s
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();
}

function safeJsonParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/* ------------------------- incremental JSONL parsing ------------------------ */

function findBalancedObject(text) {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * Pulls as many complete JSON objects as possible out of a streaming buffer.
 * Returns the unconsumed tail so it can be kept for the next chunk.
 */
export function extractObjects(buffer) {
  const objects = [];
  let rest = buffer;
  let guard = 0;
  while (rest.length && guard < 2000) {
    guard++;
    let start = -1;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "{") {
        start = i;
        break;
      }
    }
    if (start === -1) break;
    const open = rest.slice(start);
    const end = findBalancedObject(open);
    if (end === -1) {
      rest = open;
      break; // the head object is still incomplete
    }
    const candidate = open.slice(0, end);
    const parsed = safeJsonParse(candidate);
    if (parsed && typeof parsed === "object") {
      objects.push(parsed);
      rest = open.slice(end);
    } else {
      rest = open.slice(1); // malformed, skip one char and keep scanning
    }
  }
  // keep only the tail; objects longer than 6000 chars are abandoned
  const bounded = rest.length > 6000 ? rest.slice(-6000) : rest;
  return { objects, rest: bounded };
}

const QUESTION_TYPES = ["multiple_choice", "true_false", "fill_blank", "short_answer"];
const DIFFICULTIES = ["easy", "medium", "hard"];

export function normalizeQuestion(q, fallbackType = "multiple_choice") {
  if (!q || typeof q !== "object" || !q.stem) return null;
  const type = QUESTION_TYPES.includes(q.type) ? q.type : fallbackType;
  const difficulty = DIFFICULTIES.includes(q.difficulty) ? q.difficulty : "medium";
  const answer = String(q.answer ?? "").trim();
  if (!answer || !String(q.stem).trim()) return null;
  let options = null;
  if (type === "true_false") options = ["True", "False"];
  if (type === "multiple_choice") {
    if (!Array.isArray(q.options) || q.options.length !== 4) return null;
    options = q.options.map((o) => String(o ?? "").trim());
    if (options.includes("") || new Set(options.map((o) => o.toLowerCase())).size !== 4)
      return null;
  }
  if (options && !options.some((o) => o.toLowerCase() === answer.toLowerCase())) return null;
  return {
    type,
    difficulty,
    stem: String(q.stem).trim(),
    options,
    answer,
    explanation: String(q.explanation ?? "").trim(),
    page: Number.isFinite(Number(q.page)) ? Number(q.page) : null,
  };
}

export function questionKey(q) {
  return (q.stem || "").toLowerCase().replace(/\s+/g, " ").trim();
}

/* ------------------------------- detection ------------------------------- */

export async function detectStartAndChapters(samplePages, { userId = null } = {}) {
  const sample = samplePages
    .map((p) => `=== PAGE ${p.n} ===\n${String(p.text).slice(0, 3500)}`)
    .join("\n\n");

  const prompt = [
    "You are a librarian inspecting the opening pages of a scanned book.",
    "The text below is OCR/extracted text of the FIRST ~30 pages of a real textbook.",
    "Identify where the actual study content begins. The cover, title page, copyright, preface, acknowledgements, and table of contents are NOT content - skip them.",
    "If the table of contents is present, use it to map chapter titles to page ranges as accurately as possible.",
    "Then map chapter titles to page ranges for the pages that contain real content.",
    "Also propose a clean short title and author for the book.",
    "Return ONLY valid JSON with this exact shape:",
    '{"title":"short book title","author":"author name or empty string","contentStartsAtPage":14,"chapters":[{"title":"Chapter title","startPage":14,"endPage":42}]}',
    "Use the exact page numbers shown in the === PAGE markers. Fill contentStartsAtPage with 1 if you cannot decide.",
    "",
    sample,
  ].join("\n");

  const raw = stripCodeFence(await completeText(prompt, { label: "analyze", userId }));
  let json = safeJsonParse(raw);

  if (!json) {
    // last-resort regex fallback so the user still gets a result
    const startMatch = raw.match(/"contentStartsAtPage"\s*:\s*(\d+)/);
    const titleMatch = raw.match(/"title"\s*:\s*"([^"]+)"/);
    json = {
      title: titleMatch ? titleMatch[1] : null,
      author: "",
      contentStartsAtPage: startMatch ? Number(startMatch[1]) : 1,
      chapters: [],
    };
  }

  const startPage =
    Number.isFinite(Number(json.contentStartsAtPage)) && Number(json.contentStartsAtPage) >= 1
      ? Number(json.contentStartsAtPage)
      : 1;

  const chapters = Array.isArray(json.chapters)
    ? json.chapters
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
          startPage: Number(c.startPage),
          endPage: Number(c.endPage),
        }))
    : [];

  return {
    title:
      typeof json.title === "string" && json.title.trim() ? json.title.trim().slice(0, 200) : null,
    author: typeof json.author === "string" ? json.author.trim().slice(0, 120) : "",
    contentStartsAtPage: startPage,
    chapters,
  };
}

/* --------------------------------- quiz ---------------------------------- */

/**
 * Streaming quiz generator. Yields parsed, normalized question objects as soon
 * as they are complete in the model's JSONL stream. Never throws on malformed
 * JSON - malformed objects are silently skipped (the caller retries gaps).
 */
export async function* streamQuiz(
  text,
  { requested, types, difficulty, blacklist = [], subject = null, topicHints = [], userId = null },
) {
  if (requested <= 0) return;
  const typeList = types.length ? types.join(", ") : "multiple_choice";
  const black = blacklist.length
    ? `\nDO NOT repeat these question stems:\n${blacklist.map((s) => `- ${s}`).join("\n")}`
    : "";
  const subjectLine = subject
    ? `\nSubject / course: "${subject}". Treat yourself as a professor of this course - questions and wording must match the subject's standard terminology.`
    : "";
  const topicsLine = topicHints.length
    ? `\nCover these topics/chapters of the book (split the ${requested} questions evenly across them and study ALL the text under each topic before writing its questions):\n${topicHints.map((t) => `- ${t}`).join("\n")}`
    : "\nIdentify the main topics in the text, STUDY them thoroughly, and spread the questions evenly across all of them.";

  const prompt = [
    "You are a strict, expert professor writing a test for a study app.",
    "Base EVERY question ONLY on the textbook text provided below. Never invent facts. No duplicates.",
    `Create EXACTLY ${requested} questions.`,
    `Allowed question types: ${typeList}.`,
    `Difficulty target: ${difficulty}.`,
    subjectLine,
    topicsLine,
    "Only use the REAL study content (chapters, examples, definitions). NEVER write questions about a cover page, the author's name, the table of contents, copyright notes, or page numbers.",
    "Include a healthy mix: definition/concept questions, 'explain why' questions, and application questions that test real understanding of each topic.",
    "Respond with ONLY one JSON object per line (JSONL). No prose, no code fences, no array brackets, no trailing commas.",
    'Each line must look exactly like: {"id":1,"type":"multiple_choice","difficulty":"medium","stem":"...","options":["a","b","c","d"],"answer":"a","explanation":"one sentence...","page":12}',
    "Rules:",
    "- multiple_choice: exactly 4 options and answer must exactly equal one of the options.",
    '- true_false: options must be ["True","False"].',
    "- fill_blank: the stem must contain ___ and answer is the missing phrase.",
    "- short_answer: answer is 1-3 short sentences.",
    "- page: a number matching one of the === PAGE markers below; the page where the answer is found.",
    "- explanation: one sentence referencing the text.",
    black,
    "",
    text,
  ].join("\n");

  let acc = "";
  for await (const piece of streamText(prompt, { label: "quiz", userId })) {
    acc += piece;
    const { objects, rest } = extractObjects(acc);
    acc = rest;
    for (const obj of objects) {
      const q = normalizeQuestion(obj, types[0] || "multiple_choice");
      if (q) yield q;
    }
  }
  const { objects } = extractObjects(acc);
  for (const obj of objects) {
    const q = normalizeQuestion(obj, types[0] || "multiple_choice");
    if (q) yield q;
  }
}

/* --------------------------------- chat ---------------------------------- */

export function parsePageRefs(text) {
  const m = (text || "").match(/\bpages?\s*:\s*\[([0-9,\s\-–—]+)\]/i);
  if (!m) return [];
  const parts = String(m[1])
    .split(",")
    .map((p) => p.trim());
  const pages = [];
  for (const p of parts) {
    if (!p) continue;
    const range = p.match(/(\d+)\s*[-–—]\s*(\d+)/);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let i = lo; i <= hi && i - lo < 50; i++) pages.push(i);
    } else {
      const n = Number(p);
      if (Number.isFinite(n)) pages.push(n);
    }
  }
  return [...new Set(pages)].sort((a, b) => a - b);
}

/* -------------------------------- summary -------------------------------- */

function parseJsonLoose(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const trimmed = raw.trim();
  return (
    safeJsonParse(trimmed) ||
    safeJsonParse(trimmed.slice(trimmed.indexOf("{"), trimmed.lastIndexOf("}") + 1))
  );
}

/**
 * Splits pages into coherent sections: grouped by the detected chapters when
 * available (the "professor reads chapter by chapter" approach), otherwise by
 * an even character budget. Returns at most `maxSections`.
 */
function splitSections(pages, chapters = [], maxSections = 6) {
  if (!Array.isArray(pages) || !pages.length) return [];
  const groups = [];
  const validChapters = (Array.isArray(chapters) ? chapters : []).filter(
    (c) =>
      c &&
      typeof c.title === "string" &&
      Number.isFinite(Number(c.startPage)) &&
      Number.isFinite(Number(c.endPage)),
  );

  if (validChapters.length) {
    const used = new Set();
    for (const c of validChapters) {
      const lo = Number(c.startPage);
      const hi = Number(c.endPage);
      const span = pages.filter((p) => p.n >= lo && p.n <= hi);
      if (span.length) {
        groups.push({ title: String(c.title).trim() || `Pages ${lo}-${hi}`, pages: span });
        for (const p of span) used.add(p.n);
      }
    }
    const outside = pages.filter((p) => !used.has(p.n));
    if (outside.length) groups.push({ title: "Additional material", pages: outside });
  }

  if (!groups.length) {
    const total = pages.reduce((s, p) => s + String(p.text || "").length, 0);
    const budget = total / maxSections;
    let cur = [];
    let acc = 0;
    for (const p of pages) {
      cur.push(p);
      acc += String(p.text || "").length;
      if (acc >= budget && groups.length < maxSections - 1) {
        groups.push({ title: `Part ${groups.length + 1}`, pages: cur });
        cur = [];
        acc = 0;
      }
    }
    if (cur.length) groups.push({ title: `Part ${groups.length + 1}`, pages: cur });
  }

  return groups.slice(0, maxSections);
}

async function summarizeSection(title, sectionPages, subject, userId = null) {
  const text = sectionPages
    .map((p) => `=== PAGE ${p.n} ===\n${String(p.text || "").slice(0, 12000)}`)
    .join("\n\n")
    .slice(0, 160000);

  const subjectLine = subject
    ? `\nTreat this as material from a "${subject}" course. Use the standard terminology of that course and explain ideas the way a good ${subject} professor would.`
    : "";
  const prompt = [
    `You are a ${subject ? `professor of ${subject} and ` : ""}study coach creating study notes for students.`,
    `Below is a section of a textbook titled "${title}", with === PAGE markers.`,
    "Study ALL of it carefully, like a professor preparing a lecture - do not skip any major concept.",
    "Write a thorough but clear section summary covering every topic in order (5-7 short paragraphs).",
    'Then list the 6-10 most important facts, formulas or definitions a student must memorize, each with its page number in parentheses, e.g. "Mitosis creates two identical cells (p. 87)".',
    subjectLine,
    "Return ONLY valid JSON:",
    '{"title":"section title","summary":"...","keyPoints":["..."]}',
    "",
    text,
  ].join("\n");

  const raw = stripCodeFence(await completeText(prompt, { label: "summary-section", userId }));
  const json = parseJsonLoose(raw);
  return {
    title: json && typeof json.title === "string" && json.title.trim() ? json.title.trim() : title,
    summary:
      json && typeof json.summary === "string" && json.summary.trim()
        ? json.summary.trim()
        : "The AI could not summarize this section. Please try again.",
    keyPoints:
      json && Array.isArray(json.keyPoints)
        ? json.keyPoints.map((k) => String(k)).slice(0, 12)
        : [],
  };
}

async function combineSections(sectionResults, subject, userId = null) {
  const sectionsText = sectionResults
    .map(
      (s, i) =>
        `### SECTION ${i + 1}: ${s.title}\n${s.summary}\nKEY POINTS TO KEEP:\n${(s.keyPoints || [])
          .map((k) => `- ${k}`)
          .join("\n")}`,
    )
    .join("\n\n");

  const subjectLine = subject
    ? `\nThis whole book is for a "${subject}" course - keep its standard terminology.`
    : "";
  const prompt = [
    "You are a study coach finishing the final study guide for an ENTIRE textbook.",
    "Below are professor-written section summaries covering the whole book, in reading order.",
    "Synthesize them into ONE complete, well-structured book summary (7-10 short paragraphs) that flows in the book's order and covers every topic.",
    "Then give 10-14 memorize-able key points, keeping the page references where possible.",
    subjectLine,
    "Return ONLY valid JSON:",
    '{"summary":"...","keyPoints":["..."]}',
    "",
    sectionsText,
  ].join("\n");

  const raw = stripCodeFence(await completeText(prompt, { label: "summary-combine", userId }));
  const json = parseJsonLoose(raw);
  return {
    summary:
      json && typeof json.summary === "string"
        ? json.summary
        : "The AI could not produce a final summary. Please try again.",
    keyPoints:
      json && Array.isArray(json.keyPoints)
        ? json.keyPoints.map((k) => String(k)).slice(0, 14)
        : [],
  };
}

/**
 * Generates a full-book summary the way a professor would teach it: the book is
 * read in coherent sections (chapters or character blocks) and each section is
 * summarized first, then the section notes are combined into one study guide.
 */
export async function generateSummary(
  pages,
  { subject = null, chapters = [], userId = null } = {},
) {
  const pageList = (Array.isArray(pages) ? pages : []).filter((p) => p && Number(p.n) >= 1);
  if (!pageList.length) {
    return {
      summary:
        "No readable text was found in these pages. Re-upload the book or pick a wider page range.",
      keyPoints: [],
    };
  }

  const sections = splitSections(pageList, chapters);
  const results = [];
  for (const section of sections) {
    try {
      results.push(await summarizeSection(section.title, section.pages, subject, userId));
    } catch (err) {
      console.warn("[groq] summary-section failed:", (err && err.message) || err);
      results.push({ title: section.title, summary: null, keyPoints: [] });
    }
  }

  const usable = results.filter((r) => r.summary);
  if (!usable.length) throw new Error("The AI could not analyze the book right now.");

  if (usable.length === 1) {
    return { summary: usable[0].summary, keyPoints: usable[0].keyPoints };
  }
  return combineSections(usable, subject, userId);
}
