# StudyAI

StudyAI extracts text from PDFs and photos in the browser, then uses Groq to generate quizzes, flashcards, summaries and book chat. The API stores accounts, books and results in PostgreSQL (a free Neon database works).

## Deploy

Use the same repository for both services. Replace the example domains with the actual production domains.

1. **Vercel**: import the project, choose `client` as the root directory and **Vite** as the preset. Use Node 24, `npm run build` and output `dist`. Note the assigned production domain. `client/vercel.json` handles direct links and refreshes.
2. **Render**: create a free [Neon](https://neon.tech) PostgreSQL database and copy its connection string. Then create a Blueprint from `render.yaml` at the repository root. It deploys only `server` on the free plan and generates a JWT secret. Supply `DATABASE_URL` (the Neon connection string, including `?sslmode=require`), `GROQ_API_KEY` and `CLIENT_ORIGIN=https://your-app.vercel.app`.
3. Check that `https://your-api.onrender.com/api/health` returns `{"ok":true}`. On Vercel set `VITE_API_URL=https://your-api.onrender.com` (no `/api`) and redeploy. This public build variable routes requests and streaming responses directly to Render. Keep all secrets on Render.
4. Register, upload a book, generate a quiz, finish it and refresh the results page. If you add a custom domain, update `CLIENT_ORIGIN` on Render. Multiple exact origins can be separated by commas.

## Local development

Use Node 24 and npm. Copy `server/.env.example` to `server/.env`, set `DATABASE_URL` to a PostgreSQL connection string, set a long random `JWT_SECRET` and add your [Groq API key](https://console.groq.com/keys). Leave `VITE_API_URL` blank locally to use the Vite proxy.

From the repository root:

```sh
npm --prefix server ci
npm --prefix server run db:generate
npm --prefix server run db:push
npm --prefix server run dev
```

In another terminal:

```sh
npm --prefix client ci
npm --prefix client run dev
```

Open http://localhost:5173. The API listens on port 5000.

## Project layout and checks

- `client/src/pages` contains screens; `components` contains shared UI; `lib/api.js` handles JSON requests, authentication headers and streaming.
- `server/src/routes` contains API endpoints; `lib` contains Prisma and Groq integrations; `server/prisma/schema.prisma` defines the database.
- In each package run `npm run lint` and `npm run format:check`. Run `npm test` in `server` for isolated SQLite tests with a simulated AI provider, and `npm run build` in `client` for the production build.
