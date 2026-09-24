import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { Plus, Trash2, FileText, BookText, MoreVertical } from "lucide-react";

import { api } from "@/lib/api";
import { timeAgo, cn } from "@/lib/utils";
import { BookCover } from "@/components/BookCover";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function LibraryPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["books"],
    queryFn: () => api("/api/books"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api(`/api/books/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["books"] });
      toast.success("Book deleted");
    },
    onError: (err) => toast.error(err.message),
  });

  const books = data?.books || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Library</h1>
          <p className="text-sm text-muted-foreground">
            {isLoading ? "Loading your books…" : `${books.length} book${books.length === 1 ? "" : "s"}`}
          </p>
        </div>
        <Button onClick={() => navigate("/upload")}>
          <Plus className="h-4 w-4" /> Upload a book
        </Button>
      </div>

      {isError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          Could not load your library. Is the server running?
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : books.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card p-12 text-center"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BookText className="h-8 w-8" />
          </div>
          <div>
            <p className="font-medium">No books yet</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Upload a PDF or photos of a textbook and StudyAI will turn it into quizzes, flashcards and summaries.
            </p>
          </div>
          <Button onClick={() => navigate("/upload")}>
            <Plus className="h-4 w-4" /> Upload your first book
          </Button>
        </motion.div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((book, i) => (
            <motion.button
              key={book.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => navigate(`/books/${book.id}`)}
              className="group relative flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-sm transition-colors hover:border-primary/50"
            >
              <div className="flex items-start justify-between">
                <BookCover book={book} size="sm" />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-full p-1.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                      aria-label="Options"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); deleteMutation.mutate(book.id); }}>
                      <Trash2 className="h-4 w-4 text-destructive" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="min-w-0 space-y-1">
                <p className="line-clamp-1 font-semibold leading-tight">{book.title}</p>
                {book.author && <p className="line-clamp-1 text-xs text-muted-foreground">{book.author}</p>}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <Badge variant="secondary" className="gap-1">
                    <FileText className="h-3 w-3" /> {book.pageCount || book.totalPages} pages
                  </Badge>
                  {Array.isArray(book.chapters) && book.chapters.length > 0 && (
                    <Badge variant="outline">{book.chapters.length} chapters</Badge>
                  )}
                </div>
                <p className={cn("pt-1 text-[11px] text-muted-foreground")}>{timeAgo(book.createdAt)}</p>
              </div>
            </motion.button>
          ))}
        </div>
      )}
    </div>
  );
}