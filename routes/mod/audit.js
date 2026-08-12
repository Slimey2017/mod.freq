// routes/mod/audit.js
const express = require('express');
const { supabase } = require('../../lib/supabase');
const { logModAction } = require('../../lib/audit');
const { requireRole } = require('../../middleware/requireMod');
const router = express.Router();

router.get('/', async (req, res) => {
  const { actor, resourceType, limit = 100 } = req.query;
  try {
    let query = supabase
      .from('moderator_audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(Math.min(Number(limit) || 100, 500));
    if (actor) query = query.eq('actor_username', actor);
    if (resourceType) query = query.eq('resource_type', resourceType);
    const { data, error } = await query;
    if (error) throw error;
    res.json({ items: data || [] });
  } catch (err) {
    console.error('[mod/audit]', err);
    res.status(500).json({ error: 'Failed to load audit log.' });
  }
});

// --- Moderator management (admin only) ---

router.get('/moderators', requireRole('admin'), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('moderator_roles')
      .select('*')
      .order('granted_at', { ascending: false });
    if (error) throw error;
    res.json({ items: data || [] });
  } catch (err) {
    console.error('[mod/audit/moderators]', err);
    res.status(500).json({ error: 'Failed to load moderators.' });
  }
});

const VALID_ROLES = ['moderator', 'senior_mod', 'rights_reviewer', 'verification_reviewer', 'admin'];

router.post('/moderators/grant', requireRole('admin'), async (req, res) => {
  const { username, role } = req.body || {};
  if (!username || !VALID_ROLES.includes(role)) {
    return res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
  }
  try {
    // Confirm the account actually exists before granting — don't create
    // dangling roles for typo'd usernames.
    const { data: acct, error: acctErr } = await supabase
      .from('accounts').select('username').eq('username', username).single();
    if (acctErr || !acct) return res.status(404).json({ error: 'No FREQ account with that username.' });

    const { data, error } = await supabase
      .from('moderator_roles')
      .upsert({ username, role, active: true, granted_by: req.mod.username, granted_at: new Date().toISOString(), revoked_by: null, revoked_at: null },
        { onConflict: 'username,role' })
      .select()
      .single();
    if (error) throw error;

    await logModAction({
      actor: req.mod.username,
      action: 'role_granted',
      resourceType: 'moderator_roles',
      resourceId: username,
      detail: { role },
    });

    res.json({ ok: true, role: data });
  } catch (err) {
    console.error('[mod/audit/moderators/grant]', err);
    res.status(500).json({ error: 'Failed to grant role.' });
  }
});

router.post('/moderators/revoke', requireRole('admin'), async (req, res) => {
  const { username, role } = req.body || {};
  if (!username || !role) return res.status(400).json({ error: 'username and role required.' });
  if (username === req.mod.username && role === 'admin') {
    return res.status(400).json({ error: "You can't revoke your own admin role." });
  }
  try {
    const { data, error } = await supabase
      .from('moderator_roles')
      .update({ active: false, revoked_by: req.mod.username, revoked_at: new Date().toISOString() })
      .eq('username', username)
      .eq('role', role)
      .select()
      .single();
    if (error) throw error;

    // Any live mod_sessions for this user should die immediately, not
    // wait for expiry — matches requireMod's live re-check, but this
    // makes revocation take effect even faster.
    await supabase.from('mod_sessions').delete().eq('username', username);

    await logModAction({
      actor: req.mod.username,
      action: 'role_revoked',
      resourceType: 'moderator_roles',
      resourceId: username,
      detail: { role },
    });

    res.json({ ok: true, role: data });
  } catch (err) {
    console.error('[mod/audit/moderators/revoke]', err);
    res.status(500).json({ error: 'Failed to revoke role.' });
  }
});

module.exports = router;
