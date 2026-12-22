import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Flag,
  CheckCircle2,
  XCircle,
  Timer as TimerIcon,
  Check,
} from "lucide-react";

import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const TYPE_LABELS = {
  multiple_choice: "Multiple choice",
  true_false: "True / False",
  fill_blank: "Fill in the blank",
  short_answer: "Short answer",
};

export default function TakeQuizPage() {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();

  // retry-wrong mode passes only the missed questions
  const retryQuestions = location.state?.questions ?? null;
  const quizRefId = location.state?.quizId ?? quizId;

  const { data, isLoading } = useQuery({
    queryKey: ["quiz", quizRefId],
    queryFn: () => api(`/api/quizzes/${quizRefId}`),
    enabled: !retryQuestions,
  });

  const quiz = data?.quiz;
  const questions = useMemo(
    () => retryQuestions || (Array.isArray(quiz?.questions) ? quiz.questions : []),
    [retryQuestions, quiz],
  );

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [flagged, setFlagged] = useState({});
  const [momentary, setMomentary] = useState(null); // {selected, correct}
  const [mode, setMode] = useState("end"); // 'end' | 'instant'
  const [finished, setFinished] = useState(false);
  const [showOverview, setShowOverview] = useState(false);

  const startedAt = useRef(Date.now());
  const [secondsLeft, setSecondsLeft] = useState(null);

  const answersRef = useRef(answers);
  const submitting = useRef(false);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const timerSecs = quiz?.timerMin ? quiz.timerMin * 60 : null;

  // Keyboard support: A–D / 1–4 to answer, ← → to move, Enter to continue.
  // Registered on every render so it always sees fresh state.
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!questions.length || finished || showOverview) return;
      const current = questions[index];
      if (!current) return;

      if (e.key === "ArrowRight" && index < questions.length - 1) {
        setIndex((i) => i + 1);
        setMomentary(null);
      } else if (e.key === "ArrowLeft" && index > 0) {
        setIndex((i) => i - 1);
        setMomentary(null);
      } else if (current.type === "multiple_choice" || current.type === "true_false") {
        const key = e.key.toUpperCase();
        const byLetter = "ABCD".indexOf(key);
        const byNumber = ["1", "2", "3", "4"].indexOf(e.key);
        const oi = byLetter >= 0 ? byLetter : byNumber;
        if (oi >= 0 && current.options?.[oi] != null && !momentary) {
          setAnswers((a) => ({ ...a, [index]: oi }));
          if (mode === "instant") setMomentary({ selected: oi });
        }
      } else if (e.key === "Enter" && index === questions.length - 1) {
        requestFinish();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!timerSecs) return;
    const deadline = Date.now() + timerSecs * 1000;
    setSecondsLeft(timerSecs);
    const t = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (!remaining) {
        clearInterval(t);
        finish();
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerSecs]);

  const saveResult = useMutation({
    mutationFn: (payload) => api("/api/results", { method: "POST", body: payload }),
    onSuccess: (res) => {
      for (const key of ["stats", "results", "book-results", "books"]) {
        qc.invalidateQueries({ queryKey: [key] });
      }
      navigate(`/results/${res.result.id}`, { replace: true });
    },
    onError: (err) => {
      toast.error(err.message);
      submitting.current = false;
      setFinished(false);
    },
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  if (!questions.length) {
    return <p className="text-center text-muted-foreground">No questions yet in this quiz.</p>;
  }

  function requestFinish() {
    if (finished) return;
    const unanswered = questions
      .map((_, i) => i)
      .filter((i) => answers[i] === undefined || answers[i] === "");
    if (unanswered.length) {
      setShowOverview(true);
      return;
    }
    finish();
  }

  function finish() {
    if (submitting.current) return;
    submitting.current = true;
    setFinished(true);

    saveResult.mutate({
      // Always link the attempt to its quiz so review, retry, PDF export and
      // weak-topic analytics work. quizRefId is the route param (normal mode)
      // or the quiz id passed along with the retry questions.
      quizId: quizRefId || undefined,
      bookId: quiz?.bookId ?? location.state?.bookId ?? undefined,
      indices: location.state?.indices,
      answers: answersRef.current,
      timeTaken: Math.round((Date.now() - startedAt.current) / 1000),
    });
  }

  const q = questions[index];
  const selected = answers[index];

  // In "results at end" mode, no answer reveal happens on screen.

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="sr-only">Quiz</h1>
      {/* Top bar */}
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Back">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex flex-1 items-center gap-3">
          <Progress value={(index / questions.length) * 100} className="h-2" />
          <button
            onClick={() => setShowOverview(true)}
            className="shrink-0 rounded text-xs font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
            aria-label="Review answered questions"
          >
            {
              Object.keys(answers).filter((k) => answers[k] !== undefined && answers[k] !== "")
                .length
            }
            /{questions.length} answered
          </button>
        </div>
        <div className="flex items-center gap-2">
          {timerSecs && (
            <Badge variant={secondsLeft < 60 ? "destructive" : "secondary"} className="gap-1">
              <TimerIcon className="h-3 w-3" />
              {mmss(secondsLeft)}
            </Badge>
          )}
          <Button
            variant={flagged[index] ? "default" : "ghost"}
            size="icon"
            onClick={() => setFlagged((f) => ({ ...f, [index]: !f[index] }))}
            aria-label="Flag for review"
          >
            <Flag className={cn("h-4 w-4", flagged[index] && "fill-current")} />
          </Button>
        </div>
      </div>

      {/* Feedback mode select */}
      <div className="flex items-center justify-between rounded-xl border bg-card px-4 py-2.5">
        <Label className="text-xs text-muted-foreground" htmlFor="fb">
          Instant feedback
        </Label>
        <Switch
          id="fb"
          checked={mode === "instant"}
          onCheckedChange={(v) => setMode(v ? "instant" : "end")}
        />
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={index}
          initial={{ opacity: 0, x: 60 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -60 }}
          transition={{ duration: 0.25 }}
        >
          <Card className="overflow-hidden">
            <CardContent className="space-y-5 p-6">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{TYPE_LABELS[q.type] || q.type}</Badge>
                <Badge variant="outline">{q.difficulty}</Badge>
                {q.page != null && <Badge variant="outline">p.{q.page}</Badge>}
                {flagged[index] && <Badge variant="warning">Flagged</Badge>}
              </div>

              <h2 className="text-lg font-semibold leading-relaxed">{q.stem}</h2>

              {q.type === "multiple_choice" || q.type === "true_false" ? (
                <div className="space-y-2">
                  {q.options?.map((opt, oi) => {
                    const isSel = selected === oi;
                    const showCorrect =
                      momentary && momentary.selected === oi && isCorrectFor(q, oi);
                    const showWrong = momentary && isSel && !isCorrectFor(q, oi);
                    return (
                      <button
                        key={oi}
                        disabled={momentary ? true : false}
                        onClick={() => {
                          setAnswers((a) => ({ ...a, [index]: oi }));
                          if (mode === "instant") setMomentary({ selected: oi });
                        }}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-lg border p-3 text-left text-sm transition-colors",
                          momentary
                            ? showCorrect
                              ? "border-success bg-success/10"
                              : showWrong
                                ? "border-destructive bg-destructive/10"
                                : "border-input opacity-60"
                            : isSel
                              ? "border-primary bg-primary/10 font-medium"
                              : "border-input hover:border-primary/50",
                        )}
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold">
                          {String.fromCharCode(65 + oi)}
                        </span>
                        <span className="flex-1">{opt}</span>
                        {momentary && showCorrect && (
                          <CheckCircle2 className="h-4 w-4 text-success" />
                        )}
                        {momentary && showWrong && <XCircle className="h-4 w-4 text-destructive" />}
                      </button>
                    );
                  })}
                  {momentary && (
                    <div className="rounded-lg bg-muted/60 p-3 text-sm">
                      <p className="font-medium text-success">Correct answer: {q.answer}</p>
                      {q.explanation && (
                        <p className="mt-1 text-xs text-muted-foreground">{q.explanation}</p>
                      )}
                    </div>
                  )}
                </div>
              ) : q.type === "fill_blank" ? (
                <>
                  <div>
                    <Label htmlFor="fb-in">Your answer</Label>
                    <Input
                      id="fb-in"
                      placeholder="Type the missing phrase…"
                      value={typeof selected === "string" ? selected : ""}
                      disabled={!!momentary}
                      onChange={(e) => setAnswers((a) => ({ ...a, [index]: e.target.value }))}
                      className="mt-1.5"
                    />
                  </div>
                  {momentary && (
                    <div className="rounded-lg bg-muted/60 p-3 text-sm">
                      <p>
                        <span className="font-medium text-success">Correct answer:</span> {q.answer}
                      </p>
                      {q.explanation && (
                        <p className="mt-1 text-xs text-muted-foreground">{q.explanation}</p>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <Label htmlFor="sa-in">Your answer</Label>
                    <Textarea
                      id="sa-in"
                      rows={3}
                      placeholder="Answer in your own words…"
                      value={typeof selected === "string" ? selected : ""}
                      disabled={!!momentary}
                      onChange={(e) => setAnswers((a) => ({ ...a, [index]: e.target.value }))}
                      className="mt-1.5"
                    />
                  </div>
                  {momentary && (
                    <div className="rounded-lg bg-muted/60 p-3 text-sm">
                      <p>
                        <span className="font-medium text-success">Model answer:</span> {q.answer}
                      </p>
                      {q.explanation && (
                        <p className="mt-1 text-xs text-muted-foreground">{q.explanation}</p>
                      )}
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </AnimatePresence>

      <div className="flex items-center justify-between gap-3">
        <Button
          variant="outline"
          disabled={index === 0}
          onClick={() => {
            setIndex((i) => i - 1);
            setMomentary(null);
          }}
        >
          <ArrowLeft className="h-4 w-4" /> Previous
        </Button>
        {index === questions.length - 1 ? (
          <Button className="gap-2" onClick={requestFinish} disabled={finished}>
            <Check className="h-4 w-4" /> {finished ? "Finishing…" : "Finish quiz"}
          </Button>
        ) : (
          <Button
            onClick={() => {
              setIndex((i) => i + 1);
              setMomentary(null);
            }}
          >
            Next <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </div>

      <Dialog open={showOverview} onOpenChange={setShowOverview}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review before submitting</DialogTitle>
            <DialogDescription>
              {questions.filter((_, i) => answers[i] === undefined || answers[i] === "").length} of{" "}
              {questions.length} questions are still unanswered. Jump to any question below.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-8 gap-2 sm:grid-cols-10">
            {questions.map((_, i) => {
              const answered = answers[i] !== undefined && answers[i] !== "";
              return (
                <button
                  key={i}
                  onClick={() => {
                    setIndex(i);
                    setMomentary(null);
                    setShowOverview(false);
                  }}
                  className={cn(
                    "flex h-9 items-center justify-center rounded-md border text-xs font-semibold transition-colors",
                    answered
                      ? "border-success/50 bg-success/10 text-success"
                      : "border-destructive/50 bg-destructive/10 text-destructive",
                    flagged[i] && "ring-2 ring-warning",
                    i === index && "ring-2 ring-primary",
                  )}
                  aria-label={`Question ${i + 1}${answered ? ", answered" : ", unanswered"}${flagged[i] ? ", flagged" : ""}`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-success/60" /> Answered
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-destructive/60" /> Unanswered
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm ring-2 ring-warning" /> Flagged
            </span>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowOverview(false)}>
              Keep answering
            </Button>
            <Button
              onClick={() => {
                setShowOverview(false);
                finish();
              }}
              disabled={finished}
              className="gap-2"
            >
              <Check className="h-4 w-4" /> Submit anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function isCorrectFor(q, oi) {
  return String(q.options?.[oi]).trim().toLowerCase() === String(q.answer).trim().toLowerCase();
}

function mmss(sec) {
  if (sec == null) return "";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
