import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GripVertical,
  Image as ImageIcon,
  Trash2,
  ScanLine,
  FileText,
  Wand2,
  Sparkles,
} from "lucide-react";

import { api } from "@/lib/api";
import { extractAll, validateFiles, fileToDataUrl } from "@/lib/extract";
import { pickCoverColor, cn } from "@/lib/utils";
import Dropzone from "@/components/Dropzone";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useQueryClient } from "@tanstack/react-query";

const STEPS = ["Select", "Review", "Extract", "Analyze"];

export default function UploadPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [step, setStep] = useState(0);
  const [files, setFiles] = useState([]);
  const [pdfFile, setPdfFile] = useState(null);
  const [errors, setErrors] = useState([]);
  const [dragIndex, setDragIndex] = useState(null);

  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, fraction: 0, phase: "" });

  const [pages, setPages] = useState(null);
  const [thumb, setThumb] = useState("");

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [subject, setSubject] = useState("");
  const [bookId, setBookId] = useState(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [detected, setDetected] = useState(null);
  const [startPage, setStartPage] = useState(1);
  const [analysisError, setAnalysisError] = useState("");
  const [finishing, setFinishing] = useState(false);

  const isImages = files.length > 0 && !pdfFile;

  const onFiles = (list, existing = files.length) => {
    const errs = validateFiles(list, existing);
    if (errs.length) {
      setErrors(errs);
      toast.error(errs[0]);
      return;
    }
    setErrors([]);
    const pdf = list.find((f) => f.type === "application/pdf");
    const imgs = list.filter((f) => f.type !== "application/pdf");
    if (pdf) {
      setPdfFile(pdf);
      setFiles([]);
      if (imgs.length) toast.info("Images ignored — one PDF was selected. Use photos only, or just the PDF.");
      setStep(1);
      return;
    }
    if (imgs.length) {
      setFiles((prev) => [...prev, ...imgs]);
      setPdfFile(null);
    }
    setStep(1);
  };

  const reorder = (from, to) => {
    const next = [...files];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setFiles(next);
  };

  const startExtraction = async () => {
    setExtracting(true);
    setStep(2);
    // chunk so the progress UI paints before heavy work starts
    await new Promise((r) => setTimeout(r, 60));
    try {
      const result = pdfFile
        ? await extractAll({ pdfFile }, (_p) => setProgress(_p))
        : await extractAll({ imageFiles: files }, (_p) => setProgress(_p));
      setPages(result.pages);
      setThumb(result.thumb || "");
      const baseName = (pdfFile?.name || files[0]?.name || "My book").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
      setTitle(baseName.slice(0, 120));
      setStartPage(1);
      setStep(3);
    } catch (err) {
      toast.error(err.message || "Could not extract text from the files");
      setStep(1);
    } finally {
      setExtracting(false);
    }
  };

  const saveAndAnalyze = async () => {
    if (!pages?.length) return;
    setAnalyzing(true);
    setAnalysisError("");
    let cover = thumb;
    if (!cover && files[0]) cover = await fileToDataUrl(files[0]);

    try {
      const created = await api("/api/books", {
        method: "POST",
        body: {
          title: title.trim() || "Untitled book",
          author: author.trim() || null,
          totalPages: pages.length,
          contentStartPage: 1,
          coverDataUrl: cover,
          coverColor: pickCoverColor(title),
          subject: subject.trim() || null,
          pages,
        },
      });
      const id = created.book.id;
      setBookId(id);

      try {
        const res = await api(`/api/books/${id}/analyze`, { method: "POST" });
        const b = res.book;
        setDetected({ title: b.title, author: b.author, startPage: b.contentStartPage, chapters: b.chapters || [] });
        setStartPage(b.contentStartPage || 1);
        if (b.title && b.title !== title) setTitle(b.title);
        if (b.author) setAuthor(b.author);
        toast.success("AI analyzed the book opening");
      } catch (err) {
        setAnalysisError(err.message || "AI analysis unavailable");
        setDetected({ title, author, startPage: 1, chapters: [] });
        setStartPage(1);
      }
    } catch (err) {
      toast.error(err.message || "Could not save the book");
      setStep(2);
    } finally {
      setAnalyzing(false);
    }
  };

  const finish = async () => {
    setFinishing(true);
    try {
      const patch = { contentStartPage: startPage };
      if (title.trim()) patch.title = title.trim();
      if (author.trim()) patch.author = author.trim();
      if (subject.trim()) patch.subject = subject.trim();
      await api(`/api/books/${bookId}`, { method: "PATCH", body: patch });
      qc.invalidateQueries({ queryKey: ["books"] });
      toast.success("Book ready!");
      navigate(`/books/${bookId}`);
    } catch (err) {
      toast.error(err.message);
      setFinishing(false);
    }
  };

  const pctDone = extracting && progress.total
    ? Math.round((progress.fraction + (progress.current - 1) / progress.total) * 100)
    : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Stepper step={step} />

      <AnimatePresence mode="wait">
        {step === 0 && (
          <motion.div key="pick" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Dropzone onFiles={onFiles} />
            {errors.length > 0 && (
              <div className="mt-3 space-y-1 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {errors.map((e, i) => <p key={i}>• {e}</p>)}
              </div>
            )}
          </motion.div>
        )}

        {step === 1 && (
          <motion.div key="review" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  {pdfFile ? <FileText className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
                  Review your files
                </CardTitle>
                <CardDescription>
                  {pdfFile
                    ? "One PDF selected — every page will be read."
                    : `${files.length} image${files.length === 1 ? "" : "s"} — drag to reorder, delete what you don't need. Each image becomes one page.`}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {pdfFile ? (
                  <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
                    <FileText className="h-5 w-5 text-primary" />
                    <span className="truncate">{pdfFile.name}</span>
                    <Button size="icon-sm" variant="ghost" className="ml-auto" onClick={() => { setPdfFile(null); setStep(0); }} aria-label="Remove">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  files.map((f, i) => (
                    <div
                      key={f.name + i}
                      draggable
                      onDragStart={() => setDragIndex(i)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => { if (dragIndex !== null && dragIndex !== i) reorder(dragIndex, i); setDragIndex(null); }}
                      className={cn(
                        "flex items-center gap-3 rounded-lg border bg-card p-2.5 transition-colors",
                        dragIndex === i && "opacity-40 border-primary"
                      )}
                    >
                      <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground" />
                      <span className="w-8 text-xs font-semibold text-muted-foreground">{i + 1}.</span>
                      {i < 3 ? (
                        <img src={URL.createObjectURL(f)} alt="" className="h-9 w-7 rounded-sm object-cover ring-1 ring-border" />
                      ) : (
                        <div className="flex h-9 w-7 items-center justify-center rounded-sm bg-muted">
                          <ImageIcon className="h-4 w-4 text-muted-foreground" />
                        </div>
                      )}
                      <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
                      <span className="text-xs text-muted-foreground">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
                      <Button size="icon-sm" variant="ghost" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="Remove">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => { setStep(0); setFiles([]); setPdfFile(null); }}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              <Button onClick={startExtraction}>
                Extract text <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div key="extract" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Card className="p-8">
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="relative">
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ repeat: Infinity, duration: 3, ease: "linear" }}
                    className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary"
                  >
                    <ScanLine className="h-8 w-8" />
                  </motion.div>
                </div>
                <div>
                  <p className="text-lg font-semibold">
                    {progress.phase === "ocr" ? "Reading images with OCR…" : "Reading PDF pages…"}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {progress.phase === "ocr"
                      ? `Recognizing page ${progress.current} of ${progress.total}${progress.fraction > 0 && progress.fraction < 1 ? " — " + Math.round(progress.fraction * 100) + "%" : ""}`
                      : `Extracting text from page ${progress.current || 1} of ${progress.total || "…"}`}
                  </p>
                </div>
                <div className="w-full max-w-sm">
                  <Progress value={Math.max(2, pctDone)} />
                  <p className="mt-1 text-xs text-muted-foreground">{Math.max(1, pctDone)}%</p>
                </div>
                <p className="max-w-sm text-xs text-muted-foreground">
                  {progress.phase === "ocr"
                    ? "Tesseract runs in a Web Worker, so the page stays responsive."
                    : "pdf.js extracts the text right in your browser — the full file never uploads."}
                </p>
              </div>
            </Card>
          </motion.div>
        )}

        {step === 3 && pages && (
          <motion.div key="analyze" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle2 className="h-4 w-4 text-success" /> Extracted {pages.length} pages
                </CardTitle>
                <CardDescription>Name your book, then let AI find where the real content begins.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="bk-title">Book title</Label>
                    <Input id="bk-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Biology 101" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="bk-author">Author (optional)</Label>
                    <Input id="bk-author" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="e.g. Jane Doe" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bk-subject">Subject / course <span className="text-muted-foreground">(optional)</span></Label>
                  <Input id="bk-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Biology 101, Economics 201…" />
                  <p className="text-xs text-muted-foreground">Helps the AI write questions, summaries and chat answers in the right terminology.</p>
                </div>

                {!bookId ? (
                  <Button onClick={saveAndAnalyze} disabled={analyzing || !title.trim()} className="w-full gap-2">
                    <Wand2 className="h-4 w-4" />
                    {analyzing ? "Analyzing…" : "Save & analyze the book"}
                  </Button>
                ) : analyzing ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.5 }} className="h-4 w-4 rounded-full border-2 border-primary border-t-transparent" />
                      AI is reading the first 30 pages…
                    </div>
                    <Skeleton className="h-20 w-full rounded-xl" />
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl border border-primary/40 bg-primary/5 p-4">
                      <div className="flex items-start gap-3">
                        <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                        <div className="space-y-2">
                          <p className="text-sm font-medium">AI result: content starts at page {detected?.startPage ?? startPage}</p>
                          {analysisError && (
                            <p className="text-xs text-warning">{analysisError}</p>
                          )}
                          {Array.isArray(detected?.chapters) && detected.chapters.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {detected.chapters.slice(0, 8).map((c, i) => (
                                <Badge key={i} variant="secondary" className="text-[10px]">
                                  {c.title} · p{c.startPage}-{c.endPage}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-32">
                        <Label htmlFor="start-page">Content starts at page</Label>
                      </div>
                      <Input
                        id="start-page"
                        type="number"
                        min={1}
                        max={pages.length}
                        value={startPage}
                        onChange={(e) => setStartPage(Number(e.target.value) || 1)}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Pages before this (cover, TOC, preface) are ignored when generating quizzes.
                    </p>

                    <Button onClick={finish} disabled={finishing} className="w-full gap-2">
                      {finishing ? "Saving…" : "Looks good — open my book"}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Stepper({ step }) {
  return (
    <div className="flex items-center gap-2">
      {STEPS.map((label, i) => {
        const active = i === step;
        const done = i < step;
        return (
          <div key={label} className="flex flex-1 items-center gap-2">
            <div
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                done ? "bg-success text-white" : active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              )}
            >
              {done ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
            </div>
            <span className={cn("hidden text-sm sm:inline", active ? "font-medium" : "text-muted-foreground")}>{label}</span>
            {i < STEPS.length - 1 && <div className={cn("h-px flex-1", i < step ? "bg-success/60" : "bg-border")} />}
          </div>
        );
      })}
    </div>
  );
}