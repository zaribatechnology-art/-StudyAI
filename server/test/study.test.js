import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import sharp from "sharp";

test("study workflow", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "studyai-"));
  process.env.DATABASE_URL = `file:${join(dir, "test.db").replaceAll("\\", "/")}`;
  process.env.JWT_SECRET = crypto.randomUUID();
  process.env.GROQ_API_KEY = "local-test";
  process.env.NODE_ENV = "test";
  const schemaDir = mkdtempSync(join(process.cwd(), ".test-schema-"));
  const schemaPath = join(schemaDir, "schema.prisma");
  const schema = readFileSync(join(process.cwd(), "prisma", "schema.prisma"), "utf8").replace(
    'provider = "postgresql"',
    'provider = "sqlite"',
  );
  writeFileSync(schemaPath, schema);
  execFileSync(process.execPath, [
    "node_modules/prisma/build/index.js",
    "db",
    "push",
    "--schema",
    schemaPath,
    "--skip-generate",
  ]);
  execFileSync(process.execPath, [
    "node_modules/prisma/build/index.js",
    "generate",
    "--schema",
    schemaPath,
  ]);
  const { default: app } = await import("../src/index.js");
  const { prisma } = await import("../src/lib/prisma.js");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.close();
    await prisma.$disconnect();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    rmSync(schemaDir, { recursive: true, force: true, maxRetries: 5 });
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function request(path, token, body, status = 200) {
    const headers = token ? { authorization: `Bearer ${token}` } : {};
    if (body && !(body instanceof FormData)) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(body);
    }
    const res = await fetch(base + path, { headers, method: body ? "POST" : "GET", body });
    assert.equal(res.status, status, path);
    return res.json();
  }
  const account = { name: "Test", email: "one@example.org", password: "example-test" };
  const { token } = await request("/auth/register", null, account, 201);
  const other = await request(
    "/auth/register",
    null,
    { ...account, email: "two@example.org" },
    201,
  );
  await t.test("authentication and isolation", async () => {
    await request("/auth/register", null, account, 409);
    await request("/auth/login", null, account);
    await request("/books", null, null, 401);
  });
  const data = {
    title: "Science",
    pages: [{ n: 1, text: "Water is a liquid at room temperature. ".repeat(20) }],
  };
  const { book } = await request("/books", token, data, 201);
  const foreign = await request("/books", other.token, data, 201);
  const { quiz } = await request(
    `/books/${book.id}/quizzes`,
    token,
    { count: 5, types: ["true_false"], difficulty: "easy" },
    201,
  );
  const attempt = { quizId: quiz.id, answers: { 0: 1 }, indices: [3], score: 1 };
  await t.test("reject foreign and unfinished quizzes", async () => {
    await request("/results", token, attempt, 409);
    await request("/results", other.token, attempt, 404);
    await request("/results", token, { ...attempt, bookId: foreign.book.id }, 400);
  });
  await t.test("complete a streamed quiz with a simulated provider", async () => {
    const original = globalThis.fetch;
    const content =
      Array.from({ length: 5 }, (_, i) =>
        JSON.stringify({ type: "true_false", stem: `Statement ${i}`, answer: "True", page: 1 }),
      ).join("\n") + "\n";
    const payload = JSON.stringify({ choices: [{ delta: { content } }] });
    globalThis.fetch = async () =>
      new Response(`data: ${payload}\n\ndata: [DONE]\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    try {
      const stream = await original(`${base}/quizzes/${quiz.id}/events`, {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.match(await stream.text(), /event: done/);
    } finally {
      globalThis.fetch = original;
    }
  });
  await t.test("grade retries by original position and ignore supplied score", async () => {
    await request("/results", token, { ...attempt, indices: [3, 3] }, 400);
    const { result } = await request("/results", token, attempt, 201);
    assert.equal(result.score, 0);
    assert.deepEqual(result.wrongIds, [0]);
    const review = await request(`/results/${result.id}`, token);
    assert.deepEqual(
      review.result.quiz.questions.map((q) => q.stem),
      ["Statement 3"],
    );
    await request(`/results/${result.id}`, other.token, null, 404);
    const stats = await request("/results/stats/overview", token);
    assert.equal(stats.totalQuestions, 1);
  });
  await t.test("convert WebP to JPEG and reject oversized files", async () => {
    const image = await sharp({ create: { width: 10, height: 10, channels: 3, background: "red" } })
      .webp()
      .toBuffer();
    const upload = (bytes, status) => {
      const form = new FormData();
      form.append("file", new Blob([bytes], { type: "image/webp" }), "cover.webp");
      return request("/upload/cover", token, form, status);
    };
    assert.match((await upload(image, 200)).dataUrl, /^data:image\/jpeg;base64,/);
    await upload(Buffer.alloc(5242881), 413);
  });
});
