const { isDbConfigured, query } = require("../db/pool");
const {
  AUTH_COOKIE_NAME,
  verifySessionToken,
  toPublicUser,
} = require("../services/authService");

async function loadUserFromCookie(req) {
  const token = req.cookies && req.cookies[AUTH_COOKIE_NAME];
  if (!token) {
    return { user: null, reason: "missing_token" };
  }

  let payload;
  try {
    payload = verifySessionToken(token);
  } catch (err) {
    if (err.code === "AUTH_NOT_CONFIGURED") {
      throw err;
    }
    return { user: null, reason: "invalid_token" };
  }

  if (!payload || !payload.sub) {
    return { user: null, reason: "invalid_token" };
  }

  const result = await query(
    `SELECT id, email, display_name, timezone, created_at
     FROM users
     WHERE id = $1`,
    [payload.sub]
  );

  if (result.rows.length === 0) {
    return { user: null, reason: "user_not_found" };
  }

  return { user: toPublicUser(result.rows[0]), reason: null };
}

async function requireAuth(req, res, next) {
  if (!isDbConfigured()) {
    return res.status(503).json({
      error: "User accounts are unavailable because the database is not configured.",
    });
  }

  try {
    const { user, reason } = await loadUserFromCookie(req);

    if (!user) {
      const message =
        reason === "missing_token"
          ? "Authentication required. Please sign in."
          : "Your session is invalid or has expired. Please sign in again.";
      return res.status(401).json({ error: message });
    }

    req.user = user;
    return next();
  } catch (err) {
    if (err.code === "AUTH_NOT_CONFIGURED") {
      return res.status(503).json({ error: err.message });
    }
    return next(err);
  }
}

async function optionalAuth(req, res, next) {
  req.user = null;

  if (!isDbConfigured()) {
    return next();
  }

  try {
    const { user } = await loadUserFromCookie(req);
    req.user = user;
  } catch {
    req.user = null;
  }

  return next();
}

module.exports = {
  requireAuth,
  optionalAuth,
};