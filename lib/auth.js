// lib/auth.js
// Mirrors FREQ's own password hashing exactly (see FREQ server.js:
// PBKDF2_ITERS=100_000, PBKDF2_KEYLEN=64, sha256). The mod site verifies
// credentials against the SAME `accounts` table FREQ itself uses — a mod
// logs in with their normal FREQ username + password. There is no
// separate mod-only password; moderator status is purely the
// moderator_roles row, checked AFTER password verification succeeds.
const crypto = require('crypto');

const PBKDF2_ITERS = 100_000;
const PBKDF2_KEYLEN = 64;

function hashPassword(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(password, salt, PBKDF2_ITERS, PBKDF2_KEYLEN, 'sha256', (err, key) => {
      if (err) reject(err);
      else resolve(key.toString('hex'));
    });
  });
}

function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

// Timing-safe compare for hash strings of equal expected length.
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = { hashPassword, generateSessionToken, hashSessionToken, safeEqual };
