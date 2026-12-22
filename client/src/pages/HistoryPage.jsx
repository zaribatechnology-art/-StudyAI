import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ChevronRight, History } from "lucide-react";

import { api } from "@/lib/api";
import { formatDateTime, pct, cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function HistoryPage() {
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ["results"],
    queryFn: () => api("/api/results"),
  });

  const results = data?.results || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Quiz history</h1>
        <p className="text-sm text-muted-foreground">Every attempt, in one place.</p>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <History className="h-7 w-7" />
            </div>
            <p className="font-medium">No quizzes taken yet</p>
            <p className="text-sm text-muted-foreground">
              Take your first quiz from a book to see it here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {results.map((r, i) => (
            <motion.button
              key={r.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => navigate(`/results/${r.id}`)}
              className="flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left shadow-sm transition-colors hover:border-primary/50"
            >
              <div
                className={cn(
                  "flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                  r.percentage >= 70
                    ? "bg-success/15 text-success"
                    : r.percentage >= 40
                      ? "bg-warning/15 text-warning"
                      : "bg-destructive/15 text-destructive",
                )}
              >
                {pct(r.percentage)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{r.book?.title || "Untitled book"}</p>
                <p className="text-xs text-muted-foreground">
                  {r.total} questions · {r.score}/{r.total}
                  {r.quiz?.startPage ? ` · pages ${r.quiz.startPage}–${r.quiz.endPage}` : ""}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</p>
                <ChevronRight className="ml-auto mt-1 h-4 w-4 text-muted-foreground" />
              </div>
            </motion.button>
          ))}
        </div>
      )}
    </div>
  );
}
