import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  MessageSquareText,
  Layers,
  Timer,
  BookText,
  Sparkles,
  ChevronRight,
  ListChecks,
  Pencil,
  Trash2,
  PlayCircle,
  RefreshCw,
} from "lucide-react";

import { api } from "@/lib/api";
import { pct, timeAgo, cn } from "@/lib/utils";
import { BookCover } from "@/components/BookCover";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

const TYPE_LABELS = {
  multiple_choice: "Multiple choice",
  true_false: "True / False",
  fill_blank: "Fill in the blank",
  short_answer: "Short answer",
};

export default function BookDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["book", id],
    queryFn: () => api(`/api/books/${id}`),
  });

  const { data: quizData } = useQuery({
    queryKey: ["book-quizzes", id],
    queryFn: () => api(`/api/books/${id}/quizzes`),
  });

  const { data: resultsData } = useQuery({
    queryKey: ["book-results", id],
    queryFn: () => api(`/api/results?bookId=${id}`),
  });

  const book = data?.book;

  const [rangeMode, setRangeMode] = useState("auto"); // 'auto' studies all content, 'custom' uses a page range
  const [startPage, setStartPage] = useState(1);
  const [endPage, setEndPage] = useState(1);
  const [count, setCount] = useState(10);
  const [types, setTypes] = useState(["multiple_choice", "true_false"]);
  const [difficulty, setDifficulty] = useState("medium");
  const [subject, setSubject] = useState(book?.subject || "");
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [timerOn, setTimerOn] = useState(false);
  const [timerMin, setTimerMin] = useState(10);
  const [activeTab, setActiveTab] = useState("quiz");
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    title: "",
    author: "",
    subject: "",
    contentStartPage: 1,
  });
  const [pendingQuizDelete, setPendingQuizDelete] = useState(null);

  const maxPage = useMemo(
    () => (book ? book.totalPages || Math.max(...(book.pages || []).map((p) => p.n), 1) : 1),
    [book],
  );
  const contentStart = useMemo(
    () => Math.min(Math.max(book?.contentStartPage || 1, 1), maxPage),
    [book, maxPage],
  );

  useEffect(() => {
    if (!book) return;
    setSubject((s) => s || book.subject || "");
    setStartPage(contentStart);
    setEndPage(maxPage);
  }, [book, contentStart, maxPage]);

  const createQuiz = useMutation({
    mutationFn: () => {
      const body = {
        count,
        types,
        difficulty,
        subject: subject.trim() || null,
        topics: selectedTopics.length ? selectedTopics : undefined,
        timerMin: timerOn ? timerMin : null,
      };
      if (rangeMode === "custom") {
        body.startPage = Math.min(startPage, endPage, maxPage);
        body.endPage = Math.max(startPage, endPage, maxPage);
      }
      return api(`/api/books/${id}/quizzes`, { method: "POST", body });
    },
    onSuccess: (res) => {
      toast.success("Quiz ready to generate");
      navigate(`/quiz/${res.quiz.id}`);
    },
    onError: (err) => toast.error(err.message),
  });

  const summaryMutation = useMutation({
    mutationFn: () => api(`/api/books/${id}/summary`, { method: "POST" }),
    onSuccess: (res) => {
      setSummary(res);
      setSummaryLoading(false);
      qc.invalidateQueries({ queryKey: ["usage"] });
    },
    onError: (err) => {
      toast.error(err.message);
      setSummaryLoading(false);
      qc.invalidateQueries({ queryKey: ["usage"] });
    },
  });

  const saveBook = useMutation({
    mutationFn: (body) => api(`/api/books/${id}`, { method: "PATCH", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["book", id] });
      qc.invalidateQueries({ queryKey: ["books"] });
      setEditOpen(false);
      toast.success("Book updated");
    },
    onError: (err) => toast.error(err.message),
  });

  const analyzeMutation = useMutation({
    mutationFn: () => api(`/api/books/${id}/analyze`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["book", id] });
      qc.invalidateQueries({ queryKey: ["books"] });
      qc.invalidateQueries({ queryKey: ["usage"] });
      toast.success("AI analysis complete");
    },
    onError: (err) => {
      toast.error(err.message);
      qc.invalidateQueries({ queryKey: ["usage"] });
    },
  });

  const deleteQuiz = useMutation({
    mutationFn: (quizId) => api(`/api/quizzes/${quizId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["book-quizzes", id] });
      setPendingQuizDelete(null);
      toast.success("Quiz deleted");
    },
    onError: (err) => toast.error(err.message),
  });

  const openEdit = () => {
    setEditForm({
      title: book?.title || "",
      author: book?.author || "",
      subject: book?.subject || "",
      contentStartPage: book?.contentStartPage || 1,
    });
    setEditOpen(true);
  };

  const chapters = Array.isArray(book?.chapters) ? book.chapters : [];
  const quizzes = quizData?.quizzes || [];
  const attempts = resultsData?.results || [];

  if (isLoading || !book) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  const applyChapter = (c) => {
    setRangeMode("custom");
    setStartPage(c.startPage);
    setEndPage(c.endPage);
    setActiveTab("quiz");
  };

  const toggleTopic = (t) => {
    setSelectedTopics((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  };

  const genSummary = () => {
    setSummaryLoading(true);
    setSummary(null);
    summaryMutation.mutate();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <BookCover book={book} size="lg" />
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{book.title}</h1>
            {book.initialized && <Badge variant="success">AI ready</Badge>}
          </div>
          {book.author && <p className="text-muted-foreground">by {book.author}</p>}
          <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
            <Badge variant="secondary">
              <BookText className="h-3 w-3" /> {maxPage} pages
            </Badge>
            <Badge variant="outline">Content starts at p.{book.contentStartPage}</Badge>
            {chapters.length > 0 && (
              <Badge variant="outline">
                <Layers className="h-3 w-3" /> {chapters.length} chapters
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => navigate(`/books/${id}/chat`)}>
              <MessageSquareText className="h-4 w-4" /> Chat with book
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate(`/books/${id}/flashcards`)}>
              <Layers className="h-4 w-4" /> Flashcards
            </Button>
            <Button variant="outline" size="sm" onClick={openEdit}>
              <Pencil className="h-4 w-4" /> Edit details
            </Button>
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="quiz" className="gap-1.5">
            <ListChecks className="h-4 w-4" /> Quiz
          </TabsTrigger>
          <TabsTrigger value="chapters" className="gap-1.5">
            <BookText className="h-4 w-4" /> Chapters
          </TabsTrigger>
          <TabsTrigger value="summary" className="gap-1.5">
            <Sparkles className="h-4 w-4" /> Summary
          </TabsTrigger>
        </TabsList>

        <TabsContent value="quiz" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Create a quiz</CardTitle>
              <CardDescription>
                Tell us the subject and topics — the AI studies the content like a professor and
                writes questions from the real material.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-1.5">
                <Label htmlFor="subject">
                  Subject / course <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id="subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Biology 101, Cell Biology, Economics 201…"
                />
                <p className="text-xs text-muted-foreground">
                  Questions will follow this course's terminology and focus. Leave blank to let the
                  AI detect it.
                </p>
              </div>

              {chapters.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Topics to focus on</Label>
                    {selectedTopics.length > 0 && (
                      <button
                        onClick={() => setSelectedTopics([])}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Clear ({selectedTopics.length})
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {chapters.map((c, i) => {
                      const on = selectedTopics.includes(c.title);
                      return (
                        <button
                          key={i}
                          onClick={() => toggleTopic(c.title)}
                          className={cn(
                            "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                            on
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-input hover:border-primary/50",
                          )}
                        >
                          {c.title}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {selectedTopics.length
                      ? "Questions will be generated ONLY from these topics."
                      : "No selection = the AI studies the whole book and covers every topic evenly."}
                  </p>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Where to study</Label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setRangeMode("auto")}
                    className={cn(
                      "rounded-lg border p-3 text-left text-sm transition-colors",
                      rangeMode === "auto"
                        ? "border-primary bg-primary/10"
                        : "border-input hover:border-primary/50",
                    )}
                  >
                    <p className="font-medium">Whole content</p>
                    <p className="text-xs text-muted-foreground">
                      Skips cover/TOC/preface — from p.{contentStart} to p.{maxPage}
                    </p>
                  </button>
                  <button
                    onClick={() => setRangeMode("custom")}
                    className={cn(
                      "rounded-lg border p-3 text-left text-sm transition-colors",
                      rangeMode === "custom"
                        ? "border-primary bg-primary/10"
                        : "border-input hover:border-primary/50",
                    )}
                  >
                    <p className="font-medium">Custom pages</p>
                    <p className="text-xs text-muted-foreground">Quiz a specific section only</p>
                  </button>
                </div>
                {rangeMode === "custom" && (
                  <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
                    <div className="flex items-center justify-between">
                      <Label>Page range</Label>
                      <span className="text-sm font-medium text-primary">
                        {startPage} – {endPage}
                      </span>
                    </div>
                    <Slider
                      min={1}
                      max={maxPage}
                      step={1}
                      value={[Math.min(startPage, maxPage), Math.min(endPage, maxPage)]}
                      onValueChange={([s, e]) => {
                        setStartPage(s);
                        setEndPage(e);
                      }}
                    />
                    <div className="flex gap-3">
                      <div className="w-24 space-y-1">
                        <Label htmlFor="sp">From</Label>
                        <Input
                          id="sp"
                          type="number"
                          min={1}
                          max={maxPage}
                          value={Math.min(startPage, maxPage)}
                          onChange={(e) =>
                            setStartPage(
                              Math.max(
                                1,
                                Math.min(Number(e.target.value) || 1, endPage || maxPage),
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="w-24 space-y-1">
                        <Label htmlFor="ep">To</Label>
                        <Input
                          id="ep"
                          type="number"
                          min={1}
                          max={maxPage}
                          value={Math.min(endPage, maxPage)}
                          onChange={(e) =>
                            setEndPage(
                              Math.max(
                                startPage || 1,
                                Math.min(Number(e.target.value) || 1, maxPage),
                              ),
                            )
                          }
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Number of questions</Label>
                  <span className="text-sm font-medium text-primary">{count}</span>
                </div>
                <Slider
                  min={5}
                  max={100}
                  step={5}
                  value={[count]}
                  onValueChange={([v]) => setCount(v)}
                />
              </div>

              <div className="space-y-2">
                <Label>Question types</Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {Object.entries(TYPE_LABELS).map(([key, label]) => {
                    const on = types.includes(key);
                    return (
                      <button
                        key={key}
                        onClick={() =>
                          setTypes(on ? types.filter((t) => t !== key) : [...types, key])
                        }
                        className={cn(
                          "rounded-lg border p-2.5 text-xs font-medium transition-colors",
                          on
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-input hover:border-primary/50",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {types.length === 0 && (
                  <p className="text-xs text-destructive">Pick at least one type</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Difficulty</Label>
                  <Select value={difficulty} onValueChange={setDifficulty}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="easy">Easy</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="hard">Hard</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="flex items-center gap-1">
                      <Timer className="h-3.5 w-3.5" /> Timer
                    </Label>
                    <Switch checked={timerOn} onCheckedChange={setTimerOn} />
                  </div>
                  {timerOn && (
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={1}
                        max={180}
                        value={timerMin}
                        onChange={(e) => setTimerMin(Number(e.target.value) || 10)}
                        className="w-24"
                      />
                      <span className="text-xs text-muted-foreground">minutes</span>
                    </div>
                  )}
                </div>
              </div>

              <Button
                className="w-full"
                size="lg"
                disabled={createQuiz.isPending || types.length === 0}
                onClick={() => createQuiz.mutate()}
              >
                {createQuiz.isPending ? "Creating…" : "Generate quiz"}
              </Button>
            </CardContent>
          </Card>

          {quizzes.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Your quizzes</CardTitle>
                <CardDescription>
                  Resume unfinished generation, retake a finished quiz, or clean up old ones.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {quizzes.map((q) => {
                    const status = q.status || "pending";
                    const questionCount = Array.isArray(q.questions) ? q.questions.length : 0;
                    return (
                      <div
                        key={q.id}
                        className="flex w-full items-center gap-3 rounded-lg border bg-card p-3 text-left"
                      >
                        <div
                          className={cn(
                            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                            status === "done"
                              ? "bg-success/15 text-success"
                              : status === "failed"
                                ? "bg-destructive/15 text-destructive"
                                : "bg-warning/15 text-warning",
                          )}
                        >
                          <PlayCircle className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {q.count} questions · {q.difficulty}
                            {q.topics?.length
                              ? ` · ${q.topics.length} topic${q.topics.length === 1 ? "" : "s"}`
                              : ""}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            pages {q.startPage}–{q.endPage} · {timeAgo(q.createdAt)}
                          </p>
                        </div>
                        <Badge
                          variant={
                            status === "done"
                              ? "success"
                              : status === "failed"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {status === "done"
                            ? `${questionCount} ready`
                            : status === "failed"
                              ? "Failed"
                              : "Generating"}
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/quiz/${q.id}`)}
                        >
                          {status === "done" ? "Take" : status === "failed" ? "Retry" : "Resume"}
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Delete quiz"
                          onClick={() => setPendingQuizDelete(q)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {attempts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Quiz history for this book</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {attempts.slice(0, 6).map((r) => (
                    <button
                      key={r.id}
                      onClick={() => navigate(`/results/${r.id}`)}
                      className="flex w-full items-center gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/50"
                    >
                      <div
                        className={cn(
                          "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold",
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
                        <p className="truncate text-sm font-medium">{r.total} questions</p>
                        <p className="text-xs text-muted-foreground">
                          {pct(r.percentage)} · {r.score}/{r.total} · {timeAgo(r.createdAt)}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="chapters">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base">AI-mapped chapters</CardTitle>
                  <CardDescription>Click a chapter to build a quiz around it.</CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={analyzeMutation.isPending}
                  onClick={() => analyzeMutation.mutate()}
                >
                  <RefreshCw
                    className={cn("h-3.5 w-3.5", analyzeMutation.isPending && "animate-spin")}
                  />
                  {analyzeMutation.isPending
                    ? "Analyzing…"
                    : chapters.length
                      ? "Re-run AI analysis"
                      : "Run AI analysis"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {chapters.length === 0 ? (
                <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-5">
                  <p className="text-sm text-muted-foreground">
                    No chapters detected yet. The AI reads the first pages to map the book's
                    structure — chapter titles, page ranges and where the real content begins.
                  </p>
                  <Button
                    size="sm"
                    disabled={analyzeMutation.isPending}
                    onClick={() => analyzeMutation.mutate()}
                    className="gap-1.5"
                  >
                    <Sparkles className="h-4 w-4" />
                    {analyzeMutation.isPending ? "Analyzing…" : "Map this book"}
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {chapters.map((c, i) => (
                    <motion.button
                      key={i}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.04 }}
                      onClick={() => applyChapter(c)}
                      whileTap={{ scale: 0.99 }}
                      className="flex w-full items-center gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/50"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                        {i + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{c.title}</p>
                        <p className="text-xs text-muted-foreground">
                          pages {c.startPage}–{c.endPage}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </motion.button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="summary">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">AI chapter summary</CardTitle>
              <CardDescription>
                Generate an on-demand study summary with key points.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Button
                variant="outline"
                onClick={genSummary}
                disabled={summaryLoading}
                className="gap-2"
              >
                <Sparkles className="h-4 w-4" />
                {summaryLoading ? "Working…" : summary ? "Regenerate" : "Generate summary"}
              </Button>
              {summaryLoading && (
                <div className="space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-4/6" />
                </div>
              )}
              {summary && (
                <div className="space-y-3">
                  <div>
                    <h3 className="mb-1 text-sm font-semibold">Summary</h3>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                      {summary.summary}
                    </p>
                  </div>
                  <div>
                    <h3 className="mb-1 text-sm font-semibold">Key points</h3>
                    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                      {summary.keyPoints.map((k, i) => (
                        <li key={i}>{k}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit book details */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit book details</DialogTitle>
            <DialogDescription>
              Fix the title, add the course, or tell the AI where the real content starts.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-title">Title</Label>
              <Input
                id="edit-title"
                value={editForm.title}
                onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-author">Author</Label>
                <Input
                  id="edit-author"
                  value={editForm.author}
                  onChange={(e) => setEditForm((f) => ({ ...f, author: e.target.value }))}
                  placeholder="e.g. Jane Doe"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-subject">Subject / course</Label>
                <Input
                  id="edit-subject"
                  value={editForm.subject}
                  onChange={(e) => setEditForm((f) => ({ ...f, subject: e.target.value }))}
                  placeholder="e.g. Biology 101"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-start">Content starts at page</Label>
              <Input
                id="edit-start"
                type="number"
                min={1}
                max={maxPage}
                value={editForm.contentStartPage}
                onChange={(e) =>
                  setEditForm((f) => ({
                    ...f,
                    contentStartPage: Math.max(1, Math.min(Number(e.target.value) || 1, maxPage)),
                  }))
                }
              />
              <p className="text-xs text-muted-foreground">
                Cover, TOC and preface pages before this are skipped when generating quizzes.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={saveBook.isPending || !editForm.title.trim()}
              onClick={() =>
                saveBook.mutate({
                  title: editForm.title.trim(),
                  author: editForm.author.trim() || null,
                  subject: editForm.subject.trim() || null,
                  contentStartPage: editForm.contentStartPage,
                })
              }
            >
              {saveBook.isPending ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!pendingQuizDelete}
        onOpenChange={(o) => !o && setPendingQuizDelete(null)}
        title="Delete this quiz?"
        description="The generated questions will be removed. Past attempts and scores are kept."
        confirmLabel="Delete quiz"
        pending={deleteQuiz.isPending}
        onConfirm={() => deleteQuiz.mutate(pendingQuizDelete.id)}
      />
    </div>
  );
}
