const express = require("express");
const { isDbConfigured, query } = require("../db/pool");
const {
  AUTH_COOKIE_NAME,
  normalizeEmail,
  hashPassword,
  verifyPassword,
  signSessionToken,
  getAuthCookieOptions,
  getClearCookieOptions,
  toPublicUser,
} = require("../services/authService");
const { optionalAuth } = require("../middleware/authMiddleware");

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

function isValidTimezone(tz) {
  if (typeof tz !== "string" || !tz.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

function ensureAuthReady(req, res, next) {
  if (!isDbConfigured()) {
    return res.status(503).json({
      error: "User accounts are unavailable because the database is not configured.",
    });
  }
  if (!(process.env.JWT_SECRET || "").trim()) {
    return res.status(503).json({
      error: "Authentication is not configured (JWT_SECRET is missing).",
    });
  }
  return next();
}

// POST /api/auth/register
router.post("/register", ensureAuthReady, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const displayName = String(req.body?.displayName || "").trim();
    const rawTimezone = req.body?.timezone;

    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      return res.status(400).json({ error: "Please provide a valid email address." });
    }
    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({
        error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      });
    }
    if (displayName.length < 1 || displayName.length > 80) {
      return res.status(400).json({
        error: "Display name is required and must be 80 characters or fewer.",
      });
    }

    let timezone = "Asia/Kolkata";
    if (rawTimezone !== undefined && rawTimezone !== null && String(rawTimezone).trim() !== "") {
      if (!isValidTimezone(rawTimezone)) {
        return res.status(400).json({ error: "Invalid IANA timezone value." });
      }
      timezone = String(rawTimezone).trim();
    }

    const passwordHash = await hashPassword(password);

    const result = await query(
      `INSERT INTO users (email, password_hash, display_name, timezone)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, display_name, timezone, created_at`,
      [email, passwordHash, displayName, timezone]
    );

    const user = toPublicUser(result.rows[0]);
    const token = signSessionToken(user);
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

    return res.status(201).json({ user });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An account with this email already exists." });
    }
    return next(err);
  }
});

// POST /api/auth/login
router.post("/login", ensureAuthReady, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const result = await query(
      `SELECT id, email, password_hash, display_name, timezone, created_at
       FROM users
       WHERE LOWER(email) = $1`,
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const row = result.rows[0];
    const passwordValid = await verifyPassword(password, row.password_hash);
    if (!passwordValid) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const user = toPublicUser(row);
    const token = signSessionToken(user);
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

    return res.json({ user });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/logout
router.post("/logout", (req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, getClearCookieOptions());
  return res.json({ ok: true });
});

// GET /api/auth/me
router.get("/me", optionalAuth, (req, res) => {
  return res.json({
    authenticated: Boolean(req.user),
    user: req.user || null,
  });
});

module.exports = router;