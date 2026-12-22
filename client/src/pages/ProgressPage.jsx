import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip as RTooltip,
  CartesianGrid,
  BarChart,
  Bar,
  Cell,
} from "recharts";
import { motion } from "framer-motion";
import { BarChart3, TrendingUp, Target, Award, RotateCcw } from "lucide-react";

import { api } from "@/lib/api";
import { formatDate, pct, cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const BAR_COLORS = ["#6366f1", "#8b5cf6", "#06b6d4", "#10b981", "#f59e0b", "#f43f5e"];

export default function ProgressPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ["stats"],
    queryFn: () => api("/api/results/stats/overview"),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
        <span>Could not load analytics. Check your connection and try again.</span>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={isRefetching}
          onClick={() => refetch()}
        >
          <RotateCcw className={cn("h-3.5 w-3.5", isRefetching && "animate-spin")} /> Retry
        </Button>
      </div>
    );
  }

  if (!data || !data.attempts) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Your progress</h1>
          <p className="text-sm text-muted-foreground">How you're improving across your books.</p>
        </div>
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card p-12 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BarChart3 className="h-8 w-8" />
          </div>
          <div>
            <p className="font-medium">No attempts yet</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Finish your first quiz and this page will track your scores, best results and the
              topics you should review.
            </p>
          </div>
          <Button onClick={() => navigate("/")}>Go to your library</Button>
        </div>
      </div>
    );
  }

  const timeline = (data.timeline || []).map((t) => ({ ...t, label: formatDate(t.createdAt) }));
  const perBook = (data.perBook || []).map((b) => ({ name: b.title, avg: b.avgPercentage }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Your progress</h1>
        <p className="text-sm text-muted-foreground">How you're improving across your books.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={<Target className="h-5 w-5" />}
          label="Attempts"
          value={String(data.attempts)}
        />
        <StatCard
          icon={<TrendingUp className="h-5 w-5" />}
          label="Average score"
          value={pct(data.avgPercentage)}
        />
        <StatCard icon={<Award className="h-5 w-5" />} label="Best score" value={pct(data.best)} />
        <StatCard
          icon={<BarChart3 className="h-5 w-5" />}
          label="Questions answered"
          value={String(data.totalQuestions || data.totalScore)}
        />
      </div>

      {timeline.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Scores over time</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeline} margin={{ left: -18, right: 8, top: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11 }}
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11 }}
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <RTooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 12,
                    }}
                    formatter={(v) => [`${v}%`, "Score"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="percentage"
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {perBook.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Average score by book</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={perBook} margin={{ left: -18, right: 8, top: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10 }}
                    stroke="hsl(var(--muted-foreground))"
                    interval={0}
                    angle={-14}
                    textAnchor="end"
                    height={50}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11 }}
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <RTooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 12,
                    }}
                    formatter={(v) => [`${v}%`, "Average"]}
                  />
                  <Bar dataKey="avg" radius={[6, 6, 0, 0]}>
                    {perBook.map((_, i) => (
                      <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {data.topWeak?.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Topics to review</CardTitle>
            <p className="text-xs text-muted-foreground">
              Chapters where you answered most questions wrong.
            </p>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {data.topWeak.map((w, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="w-6 text-xs font-semibold text-muted-foreground">{i + 1}</span>
                  <div className="flex-1">
                    <p className="text-sm font-medium">{w.title}</p>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{
                          width: `${Math.min(100, (w.wrong / Math.max(data.topWeak[0].wrong, 1)) * 100)}%`,
                        }}
                        transition={{ delay: i * 0.06 }}
                        className="h-full rounded-full bg-destructive/70"
                      />
                    </div>
                  </div>
                  <Badge variant="outline">{w.wrong} wrong</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {data.recent?.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-semibold">Recent attempts</h2>
          <div className="space-y-2">
            {data.recent.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-lg border bg-card p-3 text-sm"
              >
                <span className="truncate">{r.title}</span>
                <span className="ml-3 shrink-0 text-xs text-muted-foreground">
                  {formatDate(r.createdAt)} ·{" "}
                  <span className="font-semibold text-foreground">{pct(r.percentage)}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value }) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <Card className="p-4">
        <div className="flex items-center gap-2 text-muted-foreground">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            {icon}
          </span>
          <span className="text-xs">{label}</span>
        </div>
        <p className="mt-3 text-2xl font-bold tracking-tight">{value}</p>
      </Card>
    </motion.div>
  );
}
