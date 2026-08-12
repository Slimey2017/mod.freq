// routes/auth.js
//
// Login flow (see spec): verify against FREQ's own `accounts` table using
// the SAME password hashing FREQ uses, THEN check moderator_roles. A
// correct password alone never grants mod-site access — the role check
// happens after credentials are confirmed, and only a passing role check
// results in a real mod_sessions row.
//
// Deliberately: this file does NOT decide "show honeypot vs real
// dashboard" — that's a client-side routing decision made from the
// isMod flag in this response. The actual DATA boundary is enforced by
// requireMod on /mod-api/*, not by anything in this file.
const express = require('express');
const { supabase } = require('../lib/supabase');
const { hashPassword, generateSessionToken, hashSessionToken, safeEqual } = require('../lib/auth');
const { MOD_SESSION_COOKIE } = require('../middleware/requireMod');
const { logModAction } = require('../lib/audit');

const router = express.Router();

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours — shorter-lived than FREQ's own login on purpose

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required.' });
  }

  const key = String(username).trim().toLowerCase();

  try {
    const { data: acct, error: acctErr } = await supabase
      .from('accounts')
      .select('username, salt, hash, is_admin, is_banned')
      .eq('username', key)
      .single();

    if (acctErr || !acct) {
      // Same generic message whether the account doesn't exist or the
      // password is wrong — don't leak which one it was.
      return res.status(401).json({ error: 'Incorrect username or password.' });
    }
    if (acct.is_banned) {
      return res.status(403).json({ error: 'This FREQ account is suspended.' });
    }

    const computedHash = await hashPassword(password, acct.salt);
    if (!safeEqual(computedHash, acct.hash)) {
      return res.status(401).json({ error: 'Incorrect username or password.' });
    }

    // Credentials are good. NOW check moderator status.
    const { data: roles, error: rolesErr } = await supabase
      .from('moderator_roles')
      .select('role, permissions, active')
      .eq('username', acct.username)
      .eq('active', true);

    if (rolesErr) {
      console.error('[mod-login] role lookup failed:', rolesErr.message);
      return res.status(500).json({ error: 'Server error checking moderator status.' });
    }

    const isMod = !!(roles && roles.length > 0);

    if (!isMod) {
      // Valid FREQ credentials, but not a moderator. No mod_sessions row
      // is created. The client will route this response into the
      // honeypot experience — but note the honeypot itself fetches
      // nothing real; this response carries no moderation data.
      return res.status(200).json({ isMod: false, username: acct.username });
    }

    // Real mod. Issue a mod-site session.
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

    const { error: sessErr } = await supabase.from('mod_sessions').insert({
      token_hash: tokenHash,
      username: acct.username,
      role_snapshot: roles,
      expires_at: expiresAt,
    });
    if (sessErr) {
      console.error('[mod-login] session insert failed:', sessErr.message);
      return res.status(500).json({ error: 'Server error creating session.' });
    }

    res.cookie(MOD_SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: SESSION_TTL_MS,
    });

    await logModAction({
      actor: acct.username,
      action: 'mod_login',
      resourceType: 'session',
      detail: { roles: roles.map(r => r.role) },
    });

    return res.status(200).json({
      isMod: true,
      username: acct.username,
      roles: roles.map(r => r.role),
      isAdmin: roles.some(r => r.role === 'admin'),
    });
  } catch (err) {
    console.error('[mod-login] unexpected error:', err);
    return res.status(500).json({ error: 'Server error during login.' });
  }
});

router.post('/logout', async (req, res) => {
  const token = req.cookies?.[MOD_SESSION_COOKIE];
  if (token) {
    const tokenHash = hashSessionToken(token);
    const { data: session } = await supabase
      .from('mod_sessions')
      .select('username')
      .eq('token_hash', tokenHash)
      .single();
    await supabase.from('mod_sessions').delete().eq('token_hash', tokenHash);
    if (session) {
      await logModAction({ actor: session.username, action: 'mod_logout', resourceType: 'session' });
    }
  }
  res.clearCookie(MOD_SESSION_COOKIE);
  return res.status(200).json({ ok: true });
});

module.exports = router;
