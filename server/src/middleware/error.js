import multer from "multer";

export function notFound(_req, res) {
  res.status(404).json({ error: "Route not found" });
}

export function errorHandler(err, _req, res, _next) {
  if (res.headersSent) return _next(err);
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE")
      return res.status(413).json({ error: "Maximum file size is 5 MB" });
    return res.status(400).json({ error: "Invalid upload" });
  }
  if (err.status === 413) return res.status(413).json({ error: "Request too large" });
  if (err.status === 400) return res.status(400).json({ error: "Invalid request" });
  console.error("Request failed", err.name, err.code);
  res.status(500).json({ error: "Request failed. Please try again." });
}
