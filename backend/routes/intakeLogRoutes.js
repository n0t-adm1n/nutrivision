const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const {
  createIntakeLog,
  getDailyIntakeSummary,
  deleteIntakeLog,
} = require("../services/intakeLogService");

const router = express.Router();

// All daily intake routes require an authenticated session cookie
router.use(requireAuth);

// POST /api/logs
router.post("/", async (req, res, next) => {
  try {
    const log = await createIntakeLog(req.user.id, req.body || {});
    return res.status(201).json({ log });
  } catch (err) {
    if (err.code === "23514") {
      err.status = 400;
    }
    return next(err);
  }
});

// GET /api/logs/daily?date=YYYY-MM-DD&timezone=Asia/Kolkata
router.get("/daily", async (req, res, next) => {
  try {
    const summary = await getDailyIntakeSummary(req.user.id, {
      date: req.query.date,
      timezone: req.query.timezone || req.user.timezone,
    });
    return res.json(summary);
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/logs/:id
router.delete("/:id", async (req, res, next) => {
  try {
    const deleted = await deleteIntakeLog(req.user.id, req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "Intake log not found." });
    }
    return res.json({ ok: true, id: req.params.id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;