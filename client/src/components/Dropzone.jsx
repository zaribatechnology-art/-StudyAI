import { useState } from "react";
import { motion } from "framer-motion";
import { UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

export default function Dropzone({
  onFiles,
  accept = "application/pdf,image/jpeg,image/png,image/webp",
  multiple = true,
}) {
  const [dragOver, setDragOver] = useState(false);
  const [inputKey, setInputKey] = useState(0);

  const handle = (list) => {
    if (!list?.length) return;
    onFiles(Array.from(list));
    setInputKey((k) => k + 1);
  };

  return (
    <motion.label
      whileTap={{ scale: 0.99 }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        handle(e.dataTransfer.files);
      }}
      className={cn(
        "flex w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition-colors",
        "focus-within:border-primary focus-within:bg-primary/5 focus-within:ring-2 focus-within:ring-ring",
        dragOver
          ? "border-primary bg-primary/5"
          : "border-border bg-card hover:border-primary/60 hover:bg-accent/40",
      )}
    >
      {/* sr-only (not display:none) keeps the picker reachable by keyboard —
          tab to it and press Enter/Space to browse files. */}
      <input
        key={inputKey}
        type="file"
        className="sr-only"
        accept={accept}
        multiple={multiple}
        aria-label="Choose files to upload"
        onChange={(e) => handle(e.target.files)}
      />
      <motion.div
        animate={dragOver ? { y: -6, scale: 1.08 } : { y: 0, scale: 1 }}
        className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary"
      >
        <UploadCloud className="h-8 w-8" />
      </motion.div>
      <div className="space-y-1">
        <p className="text-sm font-medium">
          {dragOver ? "Drop it!" : "Drag & drop your files here"}
        </p>
        <p className="mx-auto flex max-w-xs items-center justify-center gap-1 text-xs text-muted-foreground">
          or <span className="font-medium text-primary">browse files</span> — PDF or up to 20
          JPG/PNG photos
        </p>
      </div>
      <p className="text-[11px] text-muted-foreground/70">
        PDF text is extracted in your browser. Images are OCR'd locally in a Web Worker — nothing
        big ever uploads.
      </p>
    </motion.label>
  );
}
