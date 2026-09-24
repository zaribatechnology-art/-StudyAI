import { Router } from "express";
import multer from "multer";
import Jimp from "jimp";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (_req, file, cb) => {
    const ok = /^image\/(jpeg|png|webp)$/i.test(file.mimetype);
    cb(ok ? null : new Error("Only JPG, PNG and WebP images are allowed"), ok);
  },
});

/**
 * Optional custom-cover upload. Validates type + size server-side, resizes to a
 * 360px-wide JPEG thumb, and returns it as a data URL for storage.
 */
router.post("/upload/cover", requireAuth, upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    const image = await Jimp.read(req.file.buffer);
    image.scaleToFit(360, 480).quality(70).grayscale(false);
    const buffer = await image.getBufferAsync(Jimp.MIME_JPEG);
    res.json({ dataUrl: `data:image/jpeg;base64,${buffer.toString("base64")}` });
  } catch (err) {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "File too large — maximum 5 MB" });
    }
    if (err.message?.includes("Only JPG")) {
      return res.status(415).json({ error: err.message });
    }
    next(err);
  }
});

export default router;