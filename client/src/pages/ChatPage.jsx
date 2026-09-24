import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { ArrowLeft, Send, Trash2 } from "lucide-react";

import { api, streamEvents, friendlyError, isNetworkError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function ChatPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["book", id],
    queryFn: () => api(`/api/books/${id}`),
  });

  const { data: messagesData } = useQuery({
    queryKey: ["messages", id],
    queryFn: () => api(`/api/books/${id}/messages`),
  });

  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [streamPages, setStreamPages] = useState([]);
  const [viewingPage, setViewingPage] = useState(null);

  const scrollRef = useRef(null);
  const book = data?.book;
  const messages = messagesData?.messages || [];

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, streamText]);

  const clearMutation = useMutation({
    mutationFn: () => api(`/api/books/${id}/messages`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["messages", id] }),
  });

  const send = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");
    setStreamText("");
    setStreamPages([]);
    setStreaming(true);

    try {
      await streamEvents(`/api/books/${id}/chat`, {
        method: "POST",
        body: { message: text },
        onEvent: (event, payload) => {
          if (event === "token") setStreamText((t) => t + payload.text);
          else if (event === "done") {
            setStreamPages(payload.pages || []);
            qc.invalidateQueries({ queryKey: ["messages", id] });
          } else if (event === "error") {
            toast.error(payload?.message || "Chat failed");
          }
        },
      });
    } catch (err) {
      const message = friendlyError(err && err.message);
      if (isNetworkError(message)) toast.error(message);
      setStreamText((t) => t + "\n\n⚠ " + message);
    } finally {
      setStreaming(false);
      qc.invalidateQueries({ queryKey: ["messages", id] });
      qc.invalidateQueries({ queryKey: ["usage"] });
    }
  };

  if (isLoading || !book) {
    return (
      <div className="mx-auto h-[70vh] max-w-2xl space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-full w-full" />
      </div>
    );
  }

  const pageText = viewingPage
    ? (Array.isArray(book.pages) ? book.pages.find((p) => p.n === viewingPage)?.text : "") || "Page not found."
    : "";

  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-2xl flex-col gap-3">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="icon" onClick={() => navigate(`/books/${id}`)} aria-label="Back">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{book.title}</span>
          <Badge variant="secondary">Chat</Badge>
        </div>
        <Button variant="ghost" size="icon" onClick={() => clearMutation.mutate()} aria-label="Clear chat">
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto rounded-2xl border bg-card/50 p-4">
        {messages.length === 0 && !streaming && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground">
            <p className="text-base font-medium">Ask anything about this book</p>
            <p className="max-w-xs">Practice, deep understanding, wider background knowledge — I'll ground answers in the book and cite pages.</p>
            <div className="flex max-w-md flex-wrap justify-center gap-2">
              {(Array.isArray(book.chapters) ? book.chapters.slice(0, 4).map((c) => `Explain "${c.title}"`) : []).concat([
                "Summarize the whole book",
                "Quiz me on the key definitions",
                "Give me a practice question",
              ]).slice(0, 6).map((p) => (
                <button
                  key={p}
                  onClick={() => { setInput(p); }}
                  className="rounded-full border px-3 py-1.5 text-xs transition-colors hover:border-primary hover:bg-primary/10 hover:text-primary"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex justify-start">
              <div className="max-w-[92%] space-y-2 rounded-2xl rounded-bl-sm border bg-card px-4 py-3">
                <p className="whitespace-pre-line text-sm leading-relaxed">{m.content}</p>
                {Array.isArray(m.pages) && m.pages.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {m.pages.map((p) => (
                      <button key={p} onClick={() => setViewingPage(p)} className="text-xs">
                        <Badge variant="secondary" className="cursor-pointer transition-colors hover:bg-primary/20">p.{p}</Badge>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {streaming && streamText && (
          <div className="flex justify-start">
            <div className="max-w-[92%] space-y-2 rounded-2xl rounded-bl-sm border bg-card px-4 py-3">
              <motion.p initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="whitespace-pre-line text-sm leading-relaxed">
                {streamText}
                <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-primary align-middle" />
              </motion.p>
              {streamPages.length > 0 && !streaming && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {streamPages.map((p) => (
                    <Badge key={p} variant="secondary" className="cursor-pointer" onClick={() => setViewingPage(p)}>p.{p}</Badge>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {streaming && !streamText && (
          <div className="flex justify-start">
            <div className="flex gap-1 rounded-2xl rounded-bl-sm border bg-card px-4 py-3">
              {[0, 1, 2].map((d) => (
                <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground" style={{ animationDelay: `${d * 150}ms` }} />
              ))}
            </div>
          </div>
        )}
      </div>

      <form onSubmit={send} className="flex items-center gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask your book…"
          disabled={streaming}
          className="h-11"
        />
        <Button type="submit" size="icon" className="h-11 w-11" disabled={!input.trim() || streaming}>
          <Send className="h-4 w-4" />
        </Button>
      </form>

      <Dialog open={!!viewingPage} onOpenChange={(o) => !o && setViewingPage(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Page {viewingPage}
              <Badge variant="secondary">{book.title}</Badge>
            </DialogTitle>
          </DialogHeader>
          <p className="max-h-[60vh] overflow-y-auto whitespace-pre-line rounded-lg bg-muted/50 p-4 text-sm leading-relaxed">
            {pageText || "No text on this page."}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}