import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { getAiUsage } from "../util/usage.js";

const router = Router();

router.get("/usage", requireAuth, (_req, res) => {
  res.json(getAiUsage());
});

export default router;