// middleware/requireMod.js
//
// THE CORE SAFETY BOUNDARY OF THIS APP.
//
// Every route under /mod-api/* must run this middleware first. It:
//   1. Reads the mod-session cookie
//   2. Looks up the session in mod_sessions (hashed token, not raw)
//   3. Confirms it hasn't expired
//   4. Re-checks moderator_roles is still active RIGHT NOW (not just at
//      login time — a revoked mod should lose access on their very next
//      request, not whenever their session happens to expire)
//   5. Only then attaches req.mod = { username, roles } and calls next()
//
// If any step fails, the request is rejected before any handler that
// touches real moderation data ever runs. No /mod-api/* route may fetch
// data before this middleware has resolved successfully.
const { supabase } = require('../lib/supabase');
const { hashSessionToken } = require('../lib/auth');

const MOD_SESSION_COOKIE = 'freq_mod_session';

async function requireMod(req, res, next) {
  try {
    const token = req.cookies?.[MOD_SESSION_COOKIE];
    if (!token) {
      return res.status(401).json({ error: 'Not signed in.' });
    }

    const tokenHash = hashSessionToken(token);
    const { data: session, error: sessionErr } = await supabase
      .from('mod_sessions')
      .select('*')
      .eq('token_hash', tokenHash)
      .single();

    if (sessionErr || !session) {
      return res.status(401).json({ error: 'Session not found. Please sign in again.' });
    }

    if (new Date(session.expires_at).getTime() < Date.now()) {
      // Best-effort cleanup; don't block the rejection on it.
      supabase.from('mod_sessions').delete().eq('token_hash', tokenHash).then(() => {});
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }

    // Re-check role status live — never trust the role_snapshot taken at
    // login for authorization decisions, only for display/UX.
    const { data: roles, error: rolesErr } = await supabase
      .from('moderator_roles')
      .select('role, permissions, active')
      .eq('username', session.username)
      .eq('active', true);

    if (rolesErr) {
      console.error('[requireMod] role lookup failed:', rolesErr.message);
      return res.status(500).json({ error: 'Could not verify moderator status.' });
    }

    if (!roles || roles.length === 0) {
      // Role was revoked since login. Kill the session outright.
      await supabase.from('mod_sessions').delete().eq('token_hash', tokenHash);
      return res.status(403).json({ error: 'Moderator access has been revoked.' });
    }

    // Touch last_seen_at, best-effort, non-blocking.
    supabase.from('mod_sessions')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('token_hash', tokenHash)
      .then(() => {});

    req.mod = {
      username: session.username,
      roles: roles.map(r => r.role),
      isAdmin: roles.some(r => r.role === 'admin'),
      permissions: roles,
    };
    return next();
  } catch (err) {
    console.error('[requireMod] unexpected error:', err);
    return res.status(500).json({ error: 'Internal error verifying moderator session.' });
  }
}

// Convenience factory: requireRole('admin') or requireRole(['admin', 'senior_mod'])
function requireRole(roleOrRoles) {
  const allowed = Array.isArray(roleOrRoles) ? roleOrRoles : [roleOrRoles];
  return (req, res, next) => {
    if (!req.mod) {
      return res.status(500).json({ error: 'requireRole used without requireMod running first.' });
    }
    if (req.mod.isAdmin || req.mod.roles.some(r => allowed.includes(r))) {
      return next();
    }
    return res.status(403).json({ error: 'Your moderator role does not permit this action.' });
  };
}

module.exports = { requireMod, requireRole, MOD_SESSION_COOKIE };
