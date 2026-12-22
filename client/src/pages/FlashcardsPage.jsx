import { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Shuffle, Layers } from "lucide-react";

import { api } from "@/lib/api";
import { shuffle, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function FlashcardsPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const { data: quizData } = useQuery({
    queryKey: ["book-quizzes", id],
    queryFn: () => api(`/api/books/${id}/quizzes`),
  });

  const quizzes = (quizData?.quizzes || []).filter((q) => q.status === "done");
  const [selectedId, setSelectedId] = useState(null);
  const doneQuiz = quizzes.find((q) => q.id === (selectedId || quizzes[0]?.id));
  const questions = useMemo(
    () => (Array.isArray(doneQuiz?.questions) ? doneQuiz.questions : []),
    [doneQuiz],
  );

  const [order, setOrder] = useState(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [direction, setDirection] = useState(1);

  const deck = order ?? questions;

  const applyQuiz = (qid) => {
    setSelectedId(qid);
    setOrder(null);
    setIndex(0);
    setFlipped(false);
  };

  const go = (delta) => {
    if (!deck.length) return;
    setDirection(delta);
    setFlipped(false);
    setTimeout(() => {
      setIndex((i) => (i + delta + deck.length) % deck.length);
    }, 120);
  };

  const reshuffle = () => {
    setOrder(shuffle(questions));
    setIndex(0);
    setFlipped(false);
  };

  if (!quizData) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-96 w-full rounded-3xl" />
      </div>
    );
  }

  if (!quizzes.length) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-muted-foreground">No finished quizzes in this book yet.</p>
        <Button className="mt-4" onClick={() => navigate(`/books/${id}`)}>
          Back to book
        </Button>
      </div>
    );
  }

  const q = deck[index] || questions[0];

  return (
    <div className="mx-auto max-w-md space-y-5">
      <h1 className="sr-only">Flashcards</h1>
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => navigate(`/books/${id}`)}
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-primary" />
          <Select value={selectedId || quizzes[0]?.id} onValueChange={applyQuiz}>
            <SelectTrigger className="w-44 h-8 text-xs">
              <SelectValue placeholder="Pick a quiz" />
            </SelectTrigger>
            <SelectContent>
              {quizzes.map((qz) => (
                <SelectItem key={qz.id} value={qz.id}>
                  {qz.count} Qs · p{qz.startPage}–{qz.endPage}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="ghost" size="icon" onClick={reshuffle} aria-label="Shuffle">
          <Shuffle className="h-4 w-4" />
        </Button>
      </div>

      <div className="text-center text-xs text-muted-foreground">
        Card {index + 1} of {deck.length}
      </div>

      <div className="relative" style={{ perspective: "1200px" }}>
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={index}
            custom={direction}
            initial={{ opacity: 0, x: direction * 120 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -120 }}
            transition={{ duration: 0.22 }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.18}
            onDragEnd={(e, info) => {
              if (info.offset.x < -80) go(1);
              else if (info.offset.x > 80) go(-1);
            }}
            onClick={() => setFlipped((f) => !f)}
            className="cursor-pointer select-none"
            style={{ transformStyle: "preserve-3d" }}
          >
            <motion.div
              animate={{ rotateY: flipped ? 180 : 0 }}
              transition={{ duration: 0.5 }}
              style={{ transformStyle: "preserve-3d" }}
              className="relative h-[420px] w-full"
            >
              {/* Front */}
              <Card
                className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-8 text-center"
                style={{ backfaceVisibility: "hidden" }}
              >
                <div className="flex gap-2">
                  <Badge variant="secondary">{q.type}</Badge>
                  {q.page != null && <Badge variant="outline">p.{q.page}</Badge>}
                </div>
                <p className="text-lg font-semibold leading-relaxed">{q.stem}</p>
                {q.type === "multiple_choice" && q.options && (
                  <div className="mt-2 space-y-1 text-left text-sm text-muted-foreground">
                    {q.options.map((o, i) => (
                      <p key={i}>
                        {String.fromCharCode(65 + i)}. {o}
                      </p>
                    ))}
                  </div>
                )}
                <p className="mt-4 text-xs text-muted-foreground">Tap to flip</p>
              </Card>

              {/* Back */}
              <Card
                className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-8 text-center"
                style={{
                  backfaceVisibility: "hidden",
                  transform: "rotateY(180deg)",
                  background: "hsl(var(--accent))",
                }}
              >
                <p className="text-sm font-medium">Answer</p>
                <p className="text-lg font-bold text-success">{q.answer}</p>
                {q.explanation && <p className="text-sm text-muted-foreground">{q.explanation}</p>}
                <p className="mt-4 text-xs text-muted-foreground">Tap to flip back</p>
              </Card>
            </motion.div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={() => go(-1)}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex gap-1">
          {deck.slice(0, Math.min(deck.length, 12)).map((_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === index ? "w-4 bg-primary" : "w-1.5 bg-muted-foreground/30",
              )}
            />
          ))}
        </div>
        <Button variant="outline" onClick={() => go(1)}>
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
