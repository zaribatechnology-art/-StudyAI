import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { api, streamEvents, isNetworkError } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const TYPE_LABELS = {
  multiple_choice: "Multiple choice",
  true_false: "True / False",
  fill_blank: "Fill in blank",
  short_answer: "Short answer",
};

export default function GeneratingPage() {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data, error: loadError } = useQuery({
    queryKey: ["quiz", quizId],
    queryFn: () => api(`/api/quizzes/${quizId}`),
  });
  const quiz = data?.quiz;

  const [questions, setQuestions] = useState([]);
  const [total, setTotal] = useState(null);
  const [phase, setPhase] = useState("start");
  const [error, setError] = useState("");
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [nextRetry, setNextRetry] = useState(null);
  const [done, setDone] = useState(false);

  const navigated = useRef(false);
  const retries = useRef(0);

  useEffect(() => {
    if (!quiz) return;
    if (quiz.status === "done" && Array.isArray(quiz.questions) && quiz.questions.length) {
      navigate(`/quiz/${quizId}/take`, { replace: true });
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    let timer = null;

    const connect = () => {
      streamEvents(`/api/quizzes/${quizId}/events`, {
        signal: controller.signal,
        onEvent: (event, payload) => {
          if (cancelled) return;
          if (event === "status") {
            setPhase(payload?.phase || "generating");
            if (payload?.total) setTotal(payload.total);
          } else if (event === "question") {
            setQuestions((prev) => {
              const next = [...prev];
              const exists = next.findIndex((q) => q.id === payload.id);
              if (exists >= 0) next[exists] = payload;
              else next.push(payload);
              return next;
            });
          } else if (event === "done") {
            qc.invalidateQueries({ queryKey: ["quiz", quizId] });
            qc.invalidateQueries({ queryKey: ["book-quizzes"] });
            qc.invalidateQueries({ queryKey: ["books"] });
            qc.invalidateQueries({ queryKey: ["usage"] });
            setDone(true);
            setTotal(payload?.count || total);
            setTimeout(() => {
              if (!cancelled && !navigated.current) {
                navigated.current = true;
                navigate(`/quiz/${quizId}/take`, { replace: true });
              }
            }, 800);
          } else if (event === "error") {
            qc.invalidateQueries({ queryKey: ["usage"] });
            const message = payload?.message || "Generation failed";
            setError(message);
            if (isNetworkError(message)) toast.error(message);
            if (payload?.retryable && retries.current < 5) {
              const attempt = retries.current;
              retries.current += 1;
              const delay = 4000 * Math.pow(2, attempt);
              setNextRetry(delay);
              timer = setTimeout(() => {
                setRetryAttempt((n) => n + 1);
                setError("");
                setNextRetry(null);
              }, delay);
            }
          }
        },
      }).catch((err) => {
        if (!cancelled) {
          qc.invalidateQueries({ queryKey: ["usage"] });
          const message = err?.message || "Generation failed";
          setError(message);
          if (isNetworkError(message)) toast.error(message);
        }
      });
    };
    connect();

    return () => {
      cancelled = true;
      controller.abort();
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz?.id, retryAttempt]);

  if (loadError && !quiz) return <p role="alert">{loadError.message}</p>;
  const pctVal = total ? Math.min(100, Math.round((questions.length / total) * 100)) : 0;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <motion.div
          animate={done ? { scale: 0.85, opacity: 0.5 } : { rotate: 360 }}
          transition={
            done ? { duration: 0.3 } : { repeat: Infinity, duration: 2.5, ease: "linear" }
          }
          className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary"
        >
          <Sparkles className="h-6 w-6" />
        </motion.div>
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {done ? "Quiz ready!" : "Generating your quiz"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {quiz?.title || "StudyAI quiz"} · {quiz?.difficulty}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          <p className="font-medium">Couldn't generate yet</p>
          <p className="mt-1 text-destructive/90">{error}</p>
          <div className="mt-3 flex items-center gap-3">
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                retries.current = 0;
                setError("");
                setNextRetry(null);
                // A hard-failed quiz must be reset on the server first,
                // otherwise the stream immediately returns the same failure.
                if (quiz?.status === "failed") {
                  try {
                    await api(`/api/quizzes/${quizId}/retry`, { method: "POST" });
                  } catch (err) {
                    toast.error(err.message);
                    return;
                  }
                }
                setRetryAttempt((n) => n + 1);
              }}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Retry now
            </Button>
            {nextRetry ? (
              <span className="text-xs text-muted-foreground">
                Auto-retrying in {(nextRetry / 1000).toFixed(0)}s…
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                You can also go back and start a new quiz.
              </span>
            )}
          </div>
        </div>
      )}

      <Card className="p-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">
              {phase === "preparing"
                ? "Preparing content…"
                : "Studying your book and writing questions…"}
            </span>
            <span className="text-muted-foreground">
              {questions.length} / {total ?? "…"}
            </span>
          </div>
          <Progress value={pctVal || (phase === "preparing" ? 3 : 0)} />
          <p className="text-xs text-muted-foreground">
            Streaming live as the AI answers — questions appear here the moment they're ready.
          </p>
        </div>
      </Card>

      <div className="space-y-3">
        <AnimatePresence>
          {questions.map((q) => (
            <motion.div
              key={q.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              <Card className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium leading-relaxed">
                    <span className="mr-1.5 text-muted-foreground">{q.id}.</span>
                    {q.stem}
                  </p>
                  <Badge variant="secondary" className="shrink-0 text-[10px]">
                    {TYPE_LABELS[q.type] || q.type} {q.page ? `· p${q.page}` : ""}
                  </Badge>
                </div>
              </Card>
            </motion.div>
          ))}
        </AnimatePresence>

        {!done && (
          <>
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-3 rounded-xl border bg-card p-4">
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            ))}
            <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {error
                ? "Trying to recover…"
                : phase === "preparing"
                  ? "Scanning pages…"
                  : "Writing questions…"}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
