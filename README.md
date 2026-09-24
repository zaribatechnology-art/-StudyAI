# StudyAI

Turn your textbooks into quizzes. Upload a PDF or photos of pages — StudyAI reads the material (in your browser, no huge uploads), finds where the real content begins, and generates quizzes, flashcards, chat and summaries powered by Google Gemini.

## Features

- **Client-side extraction** — PDFs are parsed with `pdfjs-dist`, photos are OCR'd with `tesseract.js` in a Web Worker. Only lightweight text is ever sent to the server.
- **Smart book initialization** — AI detects the first real content page (skipping cover/TOC/preface) and maps chapters, with manual override.
- **Streaming quiz generation** — Gemini questions stream over Server-Sent Events and appear live as they're written. Parallel page-chunk processing, dedup and silent retries for malformed JSON.
- **Rich quiz engine** — pick a **subject/course** and **topics**, and the AI studies the whole content like a professor before writing questions. 5–100 questions, 4 question types, difficulty, optional timer, flagging, instant feedback or end-of-quiz results.
- **Actionable results** — score ring, per-question review with explanations + page references, "retry wrong questions", "new questions", PDF export.
- **Dashboard & progress** — book library with generated covers, Recharts analytics (scores over time, per-book averages, weak topics).
- **Extras** — 3D-flip flashcards with swipe navigation, streaming chat with clickable page references, on-demand summaries.
- **Auth** — email + password (bcrypt + JWT) so every user only sees their own books.
- **Polish** — shadcn/ui components, Framer Motion transitions, React Query caching, Sonner toasts, skeletons, system-aware dark mode, sticky mobile bottom nav.

## Tech stack

| Layer    | Tech |
|----------|------|
| Frontend | React 18 + Vite 5 + Tailwind CSS 3 + shadcn/ui + Framer Motion + React Query + Recharts |
| Backend  | Node.js + Express (ESM) |
| Storage  | SQLite via Prisma ORM |
| AI       | Google Gemini (streaming) |
| Auth     | bcryptjs + JWT |

## Folder structure

```
StudyAI/
├── README.md
├── .gitignore
├── server/
│   ├── package.json
│   ├── .env.example           ← copy to .env and fill in
│   ├── prisma/
│   │   └── schema.prisma      ← database schema
│   └── src/
│       ├── index.js           ← Express app
│       ├── lib/
│       │   ├── prisma.js      ← Prisma client
│       │   └── gemini.js      ← Gemini calls, JSONL streaming parser
│       ├── middleware/
│       │   ├── auth.js        ← JWT sign/verify
│       │   └── error.js       ← 404 + error handler
│       ├── routes/
│       │   ├── auth.js        ← register / login / me
│       │   ├── books.js       ← CRUD + start-page analysis
│       │   ├── quizzes.js     ← create + SSE live generation
│       │   ├── results.js     ← save results + stats endpoint
│       │   ├── chat.js        ← streaming chat with page refs
│       │   ├── summary.js     ← on-demand summaries
│       │   └── upload.js      ← optional cover upload (multer + jimp)
│       └── util/
│           └── sse.js         ← Server-Sent Events helper
└── client/
    ├── package.json
    ├── vite.config.js         ← dev proxy /api → :5000
    ├── tailwind.config.js
    ├── index.html
    ├── components.json        ← shadcn/ui config
    └── src/
        ├── main.jsx           ← entry (QueryClient, Router, Toaster)
        ├── App.jsx            ← routes + layout
        ├── index.css          ← Tailwind + shadcn theme vars
        ├── context/
        │   ├── AuthContext.jsx
        │   └── ThemeContext.jsx
        ├── lib/
        │   ├── api.js         ← fetch wrapper + SSE client
        │   ├── extract.js     ← pdfjs + tesseract + thumbnails
        │   └── utils.js       ← cn(), helpers
        ├── components/
        │   ├── AppShell.jsx   ← header + mobile bottom nav
        │   ├── BookCover.jsx
        │   ├── Dropzone.jsx
        │   ├── ProtectedRoute.jsx
        │   └── ui/            ← shadcn/ui primitives
        └── pages/
            ├── AuthPage.jsx
            ├── LibraryPage.jsx
            ├── UploadPage.jsx       ← 4-step upload wizard
            ├── BookDetailPage.jsx   ← quiz builder + chapters + summary
            ├── GeneratingPage.jsx   ← live SSE question stream
            ├── TakeQuizPage.jsx     ← one question at a time
            ├── ResultsPage.jsx      ← review + retry + PDF export
            ├── HistoryPage.jsx
            ├── ProgressPage.jsx     ← Recharts analytics
            ├── FlashcardsPage.jsx   ← 3D flip cards
            └── ChatPage.jsx         ← streaming chat
```

## Prisma database schema

```prisma
model User {
  id           String   @id @default(cuid())
  email        String   @unique
  password     String
  name         String
  createdAt    DateTime @default(now())
  books        Book[]
  quizResults  QuizResult[]
  chatMessages ChatMessage[]
}

model Book {
  id               String   @id @default(cuid())
  title            String
  author           String?
  totalPages       Int
  pages            String   @default("[]") // JSON-as-string: [{ n: number, text: string }]
  coverDataUrl     String?
  coverColor       String   @default("#6366f1")
  contentStartPage Int      @default(1)
  chapters         String? // JSON-as-string: [{ title, startPage, endPage }]
  subject          String? // course / subject, e.g. "Biology 101"
  initialized      Boolean  @default(false)
  createdAt        DateTime @default(now())
  userId           String
  user             User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  quizzes          Quiz[]
  quizResults      QuizResult[]
  chatMessages     ChatMessage[]
}

model Quiz {
  id         String   @id @default(cuid())
  title      String?
  startPage  Int
  endPage    Int
  count      Int
  types      String // "multiple_choice,true_false,..."
  difficulty String
  subject    String? // subject context used by the generator
  timerMin   Int?
  status     String   @default("pending") // pending | done | failed
  questions  String?  // JSON-as-string: [{ id, type, difficulty, stem, options, answer, explanation, page }]
  error      String?
  createdAt  DateTime @default(now())
  bookId     String
  book       Book     @relation(fields: [bookId], references: [id], onDelete: Cascade)
  results    QuizResult[]
}

model QuizResult {
  id         String   @id @default(cuid())
  score      Int
  total      Int
  percentage Float
  answers    Json
  wrongIds   Json
  timeTaken  Int?
  createdAt  DateTime @default(now())
  userId     String
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  quizId     String?
  quiz       Quiz?    @relation(fields: [quizId], references: [id], onDelete: Cascade)
  bookId     String?
  book       Book?    @relation(fields: [bookId], references: [id], onDelete: Cascade)
}

model ChatMessage {
  id        String   @id @default(cuid())
  role      String   // user | model
  content   String
  pages     Json?
  createdAt DateTime @default(now())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  bookId    String
  book      Book     @relation(fields: [bookId], references: [id], onDelete: Cascade)
}
```

## Setup (exact steps)

Requirements: **Node.js 18+** and npm.

### 1. Backend

```bash
cd server
cp .env.example .env        # Windows: copy .env.example .env
```

Edit `server/.env` and set:

```
JWT_SECRET="<a long random string>"
GEMINI_API_KEY="<your Gemini API key from https://aistudio.google.com/apikey>"
```

Then install, build the Prisma client and create the SQLite database:

```bash
npm install
npm run db:generate      # prisma generate
npm run db:push          # prisma db push — creates prisma/dev.db
npm run dev              # starts the API on http://localhost:5000
```

### 2. Frontend (new terminal)

```bash
cd client
npm install
npm run dev              # starts Vite on http://localhost:5173
```

Open **http://localhost:5173**, create an account, upload a PDF (or photos), and go.

### 3. Production build

```bash
cd client && npm run build && npm run preview   # serves the built app on :4173 (proxy is dev-only)
cd server  && npm start                         # serves the API on :5000
```

## API notes

- All book/quiz/chat routes are behind JWT (`Authorization: Bearer <token>`).
- Everything time-consuming is streamed: quiz generation (`GET /api/quizzes/:id/events`) and chat (`POST /api/books/:id/chat`) are Server-Sent Event responses.
- Request bodies are validated with Zod; JSON body limit is 80 MB (large enough for extracted page text).
- Cover uploads go through multer (5 MB limit, JPG/PNG/WebP only) and are resized with Jimp.
- No payments, subscriptions, or usage limits.

## How the speed optimizations work

1. **PDFs never upload.** `client/src/lib/extract.js` runs pdf.js locally and sends only strings.
2. **OCR runs in a Web Worker.** Tesseract.js processes up to 20 images sequentially without freezing the UI, with per-page progress.
3. **AI streams.** The server asks Gemini for JSONL and re-emits each complete question over SSE as it arrives — no 30-second blank screen.
4. **Topic-first generation.** Content is split by chapter/topic (falling back to character chunks) and fed to the model as a professor with the subject context. Front matter (cover, TOC, preface) is skipped automatically; AI page guesses are clamped to the real page set. A silent background retry tops up any lost questions.
5. **Data stays fresh.** React Query caches book/quiz/results so navigating around is instant.