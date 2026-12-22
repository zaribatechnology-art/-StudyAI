import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { getAiUsage } from "../util/usage.js";

const router = Router();

router.get("/usage", requireAuth, (req, res) => {
  res.json(getAiUsage(req.userId));
});

export default router;
