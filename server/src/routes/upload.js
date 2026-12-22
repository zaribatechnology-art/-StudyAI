import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => {
    const ok = /^image\/(jpeg|png|webp)$/i.test(file.mimetype);
    cb(null, ok);
  },
});

/**
 * Optional custom-cover upload. Validates type + size server-side, resizes to a
 * 360px-wide JPEG thumb, and returns it as a data URL for storage.
 */
router.post("/upload/cover", requireAuth, upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(415).json({ error: "Select a JPG, PNG or WebP image" });
    const image = sharp(req.file.buffer, { limitInputPixels: 25000000 });
    if (!["jpeg", "png", "webp"].includes((await image.metadata()).format)) {
      return res.status(415).json({ error: "Unsupported image format" });
    }
    const buffer = await image
      .rotate()
      .resize(360, 480, { fit: "inside" })
      .jpeg({ quality: 70 })
      .toBuffer();
    res.json({ dataUrl: `data:image/jpeg;base64,${buffer.toString("base64")}` });
  } catch {
    res.status(400).json({ error: "Invalid image or image exceeds 25 megapixels" });
  }
});

export default router;
