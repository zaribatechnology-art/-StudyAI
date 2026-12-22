import { cn } from "@/lib/utils";

export function BookCover({ book, className, size = "md" }) {
  const sizes = {
    sm: "h-20 w-14 text-[10px]",
    md: "h-28 w-20 text-sm",
    lg: "h-40 w-28 text-base",
  };

  const color = book?.coverColor || "#6366f1";

  if (book?.coverDataUrl) {
    return (
      <div
        className={cn(
          "relative shrink-0 overflow-hidden rounded-md shadow-md ring-1 ring-black/10",
          sizes[size],
          className,
        )}
      >
        <img src={book.coverDataUrl} alt={book.title} className="h-full w-full object-cover" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden rounded-md shadow-md ring-1 ring-black/10",
        sizes[size],
        className,
      )}
      style={{
        background: `linear-gradient(145deg, ${color}, ${color}bb 60%, ${color}88)`,
      }}
    >
      <div
        className="absolute inset-0 opacity-20"
        style={{ background: "radial-gradient(circle at 20% 15%, #fff, transparent 45%)" }}
      />
      <div className="absolute inset-x-0 bottom-0 p-1.5 font-semibold leading-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.35)]">
        {book?.title?.slice(0, 40) || "Untitled"}
      </div>
    </div>
  );
}
