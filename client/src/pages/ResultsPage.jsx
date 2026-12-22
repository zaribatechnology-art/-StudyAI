import { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  RefreshCw,
  FileDown,
  BookOpen,
  Award,
} from "lucide-react";

import { api } from "@/lib/api";
import { cn, formatDateTime, pct } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

const TYPE_LABELS = {
  multiple_choice: "Multiple choice",
  true_false: "True / False",
  fill_blank: "Fill in blank",
  short_answer: "Short answer",
};

function messageFor(p) {
  if (p >= 90) return "Outstanding! You've absolutely mastered this material. 🌟";
  if (p >= 75) return "Great work! You clearly understand these pages. 🎉";
  if (p >= 50) return "Solid effort. A quick review of the missed points will lock it in. 💪";
  if (p >= 30) return "Keep going! Review the explanations and retry the quiz. 📚";
  return "Don't stress — reread the pages and try again. You'll get there! 🌱";
}

export default function ResultsPage() {
  const { resultId } = useParams();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ["result", resultId],
    queryFn: () => api(`/api/results/${resultId}`),
  });

  const result = data?.result;
  const quiz = result?.quiz;
  const questions = useMemo(() => (Array.isArray(quiz?.questions) ? quiz.questions : null), [quiz]);
  const answers = result?.answers || {};
  const wrong = new Set(result?.wrongIds || []);

  const [exporting, setExporting] = useState(false);

  const newQuiz = useMutation({
    mutationFn: () =>
      api(`/api/books/${quiz.bookId}/quizzes`, {
        method: "POST",
        body: {
          startPage: quiz.startPage,
          endPage: quiz.endPage,
          count: quiz.count,
          types: quiz.types.split(","),
          difficulty: quiz.difficulty,
          subject: quiz.subject || undefined,
          topics: Array.isArray(quiz.topics) && quiz.topics.length ? quiz.topics : undefined,
          timerMin: quiz.timerMin,
        },
      }),
    onSuccess: (res) => {
      toast.success("New questions on the way!");
      navigate(`/quiz/${res.quiz.id}`);
    },
    onError: (err) => toast.error(err.message),
  });

  if (isLoading || !result) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-52 w-full rounded-2xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  const retryWrong = () => {
    if (!questions || !wrong.size) return;
    const missed = questions.filter((_, i) => wrong.has(i));
    navigate(`/quiz/${quiz?.id}/take`, {
      state: {
        questions: missed,
        indices: questions.flatMap((_, i) => (wrong.has(i) ? [result.indices?.[i] ?? i] : [])),
        quizId: quiz?.id,
        bookId: quiz?.bookId || result.bookId,
      },
    });
  };

  const exportPdf = async () => {
    setExporting(true);
    try {
      const { jsPDF } = await import("jspdf");
      const { autoTable } = await import("jspdf-autotable");
      const doc = new jsPDF({ unit: "pt", format: "a4" });

      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.text(result.book?.title || "StudyAI", 40, 40);
      doc.setFontSize(11);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(100);
      doc.text(
        `Quiz review — ${formatDateTime(result.createdAt)} — Score ${result.score}/${result.total} (${pct(result.percentage)})`,
        40,
        58,
      );

      const body = [];
      if (questions) {
        questions.forEach((q, i) => {
          const user = answers[i];
          const userText =
            typeof user === "number" && q.options?.[user] != null
              ? `Option ${String.fromCharCode(65 + user)}: ${q.options[user]}`
              : String(user ?? "(no answer)");
          const correct = !wrong.has(i);
          body.push([
            `${i + 1}. ${q.stem}`,
            TYPE_LABELS[q.type] || q.type,
            userText,
            q.answer,
            correct ? "Correct" : "Incorrect",
            q.page ? `p.${q.page}` : "",
          ]);
        });
      }

      autoTable(doc, {
        startY: 72,
        head: [["Question", "Type", "Your answer", "Correct answer", "Result", "Page"]],
        body,
        styles: { fontSize: 9, cellPadding: 6 },
        headStyles: { fillColor: [99, 102, 241] },
        alternateRowStyles: { fillColor: [245, 245, 248] },
        didParseCell: (d) => {
          if (d.section === "body" && d.column.index === 4) {
            d.cell.styles.textColor = d.cell.raw === "Correct" ? [16, 185, 129] : [239, 68, 68];
            d.cell.styles.fontStyle = "bold";
          }
        },
      });
      doc.save(
        `studyai-${(result.book?.title || "quiz").replace(/[^\w]+/g, "-").slice(0, 40)}.pdf`,
      );
      toast.success("PDF exported");
    } catch (err) {
      toast.error("Could not export PDF");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="sr-only">Quiz results</h1>
      {/* Score hero */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="overflow-hidden">
          <div className="flex flex-col items-center gap-4 p-8 text-center">
            <motion.div
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 200, damping: 15 }}
              className="relative flex h-36 w-36 items-center justify-center rounded-full"
              style={{
                background: `conic-gradient(${result.percentage >= 70 ? "hsl(152 70% 42%)" : result.percentage >= 40 ? "hsl(38 95% 50%)" : "hsl(0 72% 54%)"} ${result.percentage * 3.6}deg, hsl(var(--muted)) 0deg)`,
              }}
            >
              <div className="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-card">
                <span className="text-3xl font-extrabold">{pct(result.percentage)}</span>
                <span className="text-xs text-muted-foreground">
                  {result.score} / {result.total}
                </span>
              </div>
            </motion.div>
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-primary" />
              <p className="font-medium">{messageFor(result.percentage)}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Badge variant="secondary">
                <BookOpen className="h-3 w-3" /> {result.book?.title}
              </Badge>
              {quiz && (
                <Badge variant="outline">
                  pages {quiz.startPage}–{quiz.endPage}
                </Badge>
              )}
              <Badge variant="outline">{formatDateTime(result.createdAt)}</Badge>
              {result.timeTaken != null && (
                <Badge variant="outline">{Math.round(result.timeTaken / 60)} min</Badge>
              )}
            </div>
          </div>
        </Card>
      </motion.div>

      {/* Actions */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <ActionButton
          icon={<RotateCcw className="h-4 w-4" />}
          label={wrong.size ? `Retry ${wrong.size} wrong` : "Retry"}
          disabled={!wrong.size || !questions}
          onClick={retryWrong}
        />
        <ActionButton
          icon={<RefreshCw className="h-4 w-4" />}
          label="New questions"
          disabled={!quiz}
          loading={newQuiz.isPending}
          onClick={() => newQuiz.mutate()}
        />
        <ActionButton
          icon={<FileDown className="h-4 w-4" />}
          label="Export PDF"
          disabled={!questions}
          loading={exporting}
          onClick={exportPdf}
        />
        <ActionButton
          icon={<BookOpen className="h-4 w-4" />}
          label="Open book"
          onClick={() =>
            (quiz?.bookId || result.bookId) && navigate(`/books/${quiz?.bookId || result.bookId}`)
          }
        />
      </div>

      {/* Review */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Question review</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!questions ? (
            <p className="text-sm text-muted-foreground">
              The original quiz was deleted, so question review isn't available for this attempt.
              Your score and history are still saved.
            </p>
          ) : (
            questions.map((q, i) => {
              const miss = wrong.has(i);
              const user = answers[i];
              const userText =
                typeof user === "number" && q.options?.[user] != null
                  ? `${String.fromCharCode(65 + user)}. ${q.options[user]}`
                  : String(user ?? "(no answer)");
              return (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className={cn(
                    "rounded-xl border p-4",
                    miss
                      ? "border-destructive/40 bg-destructive/5"
                      : "border-success/40 bg-success/5",
                  )}
                >
                  <div className="flex items-start gap-2">
                    {miss ? (
                      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                    )}
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="text-sm font-medium leading-relaxed">
                        {i + 1}. {q.stem}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant="secondary">{TYPE_LABELS[q.type] || q.type}</Badge>
                        {q.page != null && <Badge variant="outline">p.{q.page}</Badge>}
                      </div>
                      <div className="grid gap-1.5 text-sm sm:grid-cols-2">
                        <div className="rounded-md bg-background/70 p-2.5">
                          <span className="text-xs text-muted-foreground">Your answer</span>
                          <p className={cn("mt-0.5", miss && "text-destructive")}>{userText}</p>
                        </div>
                        <div className="rounded-md bg-background/70 p-2.5">
                          <span className="text-xs text-muted-foreground">Correct answer</span>
                          <p className="mt-0.5 font-medium text-success">{q.answer}</p>
                        </div>
                      </div>
                      {q.explanation && (
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {q.explanation}
                        </p>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ActionButton({ icon, label, onClick, disabled, loading }) {
  return (
    <Button
      variant="outline"
      className="flex h-auto flex-col gap-1.5 py-3"
      onClick={onClick}
      disabled={disabled || loading}
    >
      {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : icon}
      <span className="text-xs font-medium">{label}</span>
    </Button>
  );
}
