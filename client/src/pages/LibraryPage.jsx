import { useMemo, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  FileText,
  BookText,
  MoreVertical,
  Search,
  Pencil,
  RotateCcw,
} from "lucide-react";

import { api } from "@/lib/api";
import { timeAgo, cn } from "@/lib/utils";
import { BookCover } from "@/components/BookCover";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const SORTS = [
  { key: "recent", label: "Newest first" },
  { key: "oldest", label: "Oldest first" },
  { key: "title", label: "Title A–Z" },
  { key: "pages", label: "Most pages" },
];

export default function LibraryPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [pendingDelete, setPendingDelete] = useState(null);

  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ["books"],
    queryFn: () => api("/api/books"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api(`/api/books/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      for (const key of ["books", "stats", "results"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      setPendingDelete(null);
      toast.success("Book deleted");
    },
    onError: (err) => toast.error(err.message),
  });

  const books = useMemo(() => data?.books ?? [], [data]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = books.filter(
      (b) =>
        !q ||
        b.title?.toLowerCase().includes(q) ||
        b.author?.toLowerCase().includes(q) ||
        b.subject?.toLowerCase().includes(q),
    );
    if (sort === "title") list.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    else if (sort === "pages")
      list.sort((a, b) => (b.pageCount || b.totalPages || 0) - (a.pageCount || a.totalPages || 0));
    else if (sort === "oldest") list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    else list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return list;
  }, [books, search, sort]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Library</h1>
          {isLoading ? (
            <p role="status">Loading your books…</p>
          ) : (
            books.length > 0 && (
              <p className="text-sm text-muted-foreground" role="status">
                {search.trim() && `${visible.length} of `}
                {books.length} {books.length === 1 ? "book" : "books"}
              </p>
            )
          )}
        </div>
        {books.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search books…"
                aria-label="Search books"
                className="pl-9"
              />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" aria-label="Sort books">
                  {SORTS.find((s) => s.key === sort)?.label}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {SORTS.map((s) => (
                  <DropdownMenuItem key={s.key} onClick={() => setSort(s.key)}>
                    {s.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button className="w-full sm:w-auto" onClick={() => navigate("/upload")}>
              <Plus className="h-4 w-4" /> Upload a book
            </Button>
          </div>
        )}
      </div>

      {isError && (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between"
        >
          <span>Could not load your library. Check your connection and try again.</span>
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
      )}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : isError && !data ? null : books.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center gap-5 rounded-2xl border bg-card px-5 py-12 text-center sm:py-20"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BookText className="h-8 w-8" />
          </div>
          <div>
            <h2 className="text-xl font-semibold tracking-tight">What are you studying?</h2>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Add a PDF or photos of your notes to make practice quizzes, flashcards and summaries.
            </p>
          </div>
          <Button onClick={() => navigate("/upload")}>
            <Plus className="h-4 w-4" /> Upload your first book
          </Button>
        </motion.div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-card p-10 text-center">
          <p className="font-medium">No books match “{search}”</p>
          <p className="text-sm text-muted-foreground">Try a different title, author or subject.</p>
          <Button variant="outline" size="sm" onClick={() => setSearch("")}>
            Clear search
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((book, i) => (
            <motion.article
              key={book.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.04, 0.3) }}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.98 }}
              className="relative flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-primary/50 focus-within:ring-2 focus-within:ring-ring"
            >
              <div className="flex items-start justify-between">
                <BookCover book={book} size="sm" />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      className="relative z-10 -mr-2 -mt-2 grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                      aria-label={`Options for ${book.title}`}
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/books/${book.id}`);
                      }}
                    >
                      <Pencil className="h-4 w-4" /> Open & edit
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingDelete(book);
                      }}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="min-w-0 space-y-1">
                <Link
                  to={`/books/${book.id}`}
                  className="font-semibold leading-tight after:absolute after:inset-0 after:rounded-2xl"
                >
                  <span className="line-clamp-2 break-words">{book.title}</span>
                </Link>
                {book.author && (
                  <p className="line-clamp-1 text-xs text-muted-foreground">{book.author}</p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <Badge variant="secondary" className="gap-1">
                    <FileText className="h-3 w-3" /> {book.pageCount || book.totalPages}{" "}
                    {(book.pageCount || book.totalPages) === 1 ? "page" : "pages"}
                  </Badge>
                  {Array.isArray(book.chapters) && book.chapters.length > 0 && (
                    <Badge variant="outline">{book.chapters.length} chapters</Badge>
                  )}
                </div>
                <p className="pt-1 text-xs text-muted-foreground">{timeAgo(book.createdAt)}</p>
              </div>
            </motion.article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title={`Delete “${pendingDelete?.title || "this book"}”?`}
        description="This permanently removes the book along with its quizzes, attempts and chat history. This can't be undone."
        confirmLabel="Delete book"
        pending={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate(pendingDelete.id)}
      />
    </div>
  );
}
