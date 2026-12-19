const crypto = require("crypto");
const util = require("util");
const jwt = require("jsonwebtoken");

const scryptAsync = util.promisify(crypto.scrypt);
const KEY_LENGTH = 64;
const AUTH_COOKIE_NAME = "nv_session";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || "").trim();
  if (!secret) {
    const err = new Error("Authentication is not configured (JWT_SECRET is missing).");
    err.status = 503;
    err.code = "AUTH_NOT_CONFIGURED";
    throw err;
  }
  return secret;
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scryptAsync(password, salt, KEY_LENGTH);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== "string" || !storedHash.includes(":")) {
    return false;
  }

  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) {
    return false;
  }

  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = await scryptAsync(password, salt, keyBuf.length);

  if (derivedBuf.length !== keyBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

function signSessionToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

function verifySessionToken(token) {
  return jwt.verify(token, getJwtSecret());
}

function getAuthCookieOptions() {
  const isSecure =
    String(process.env.COOKIE_SECURE || "").toLowerCase() === "true" ||
    process.env.NODE_ENV === "production";

  return {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
    maxAge: SEVEN_DAYS_MS,
  };
}

function getClearCookieOptions() {
  const { httpOnly, sameSite, secure, path } = getAuthCookieOptions();
  return { httpOnly, sameSite, secure, path };
}

function toPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    timezone: row.timezone,
    createdAt: row.created_at,
  };
}

module.exports = {
  AUTH_COOKIE_NAME,
  normalizeEmail,
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  getAuthCookieOptions,
  getClearCookieOptions,
  toPublicUser,
};