// routes/mod/accounts.js
const express = require('express');
const { supabase } = require('../../lib/supabase');
const { logModAction } = require('../../lib/audit');
const router = express.Router();

router.get('/search', async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) return res.json({ items: [] });
  try {
    const { data, error } = await supabase
      .from('accounts')
      .select('username, display_name, email, is_admin, is_banned, is_premium, created_at')
      .ilike('username', `%${q}%`)
      .limit(20);
    if (error) throw error;
    res.json({ items: data || [] });
  } catch (err) {
    console.error('[mod/accounts/search]', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

router.get('/:username/restrictions', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('account_restrictions')
      .select('*')
      .eq('username', req.params.username)
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ items: data || [] });
  } catch (err) {
    console.error('[mod/accounts/restrictions]', err);
    res.status(500).json({ error: 'Failed to load restrictions.' });
  }
});

// Granular restriction flags — matches account_restrictions columns
// exactly (can_publish_music, can_send_messages, can_upload_files, etc.)
// rather than a single blunt ban switch.
router.post('/:username/restrict', async (req, res) => {
  const { username } = req.params;
  const {
    severity, reason, endsAt,
    canPublishMusic = true, canCreatePosts = true, canSendMessages = true,
    canCreateGroups = true, canUploadFiles = true, canUseDjBoom = true,
    canComment = true, canFollow = true, canEarnMp = true, canPurchaseItems = true,
    appealAllowed = true,
  } = req.body || {};

  if (!severity || !reason) {
    return res.status(400).json({ error: 'severity and reason are required.' });
  }

  try {
    const { data, error } = await supabase.from('account_restrictions').insert({
      username,
      severity,
      reason,
      moderator_decision: severity,
      starts_at: new Date().toISOString(),
      ends_at: endsAt || null,
      active: true,
      can_publish_music: canPublishMusic,
      can_create_posts: canCreatePosts,
      can_send_messages: canSendMessages,
      can_create_groups: canCreateGroups,
      can_upload_files: canUploadFiles,
      can_use_dj_boom: canUseDjBoom,
      can_comment: canComment,
      can_follow: canFollow,
      can_earn_mp: canEarnMp,
      can_purchase_items: canPurchaseItems,
      appeal_allowed: appealAllowed,
      created_by: req.mod.username,
    }).select().single();
    if (error) throw error;

    await logModAction({
      actor: req.mod.username,
      action: 'account_restricted',
      resourceType: 'account',
      resourceId: username,
      reason,
      detail: { severity, restriction_id: data?.id },
    });

    res.json({ ok: true, restriction: data });
  } catch (err) {
    console.error('[mod/accounts/restrict]', err);
    res.status(500).json({ error: 'Failed to apply restriction.' });
  }
});

router.post('/:username/restrictions/:id/lift', async (req, res) => {
  const { id, username } = req.params;
  const { reason } = req.body || {};
  try {
    const { data, error } = await supabase
      .from('account_restrictions')
      .update({
        active: false,
        lifted_by: req.mod.username,
        lifted_at: new Date().toISOString(),
        lift_reason: reason || null,
      })
      .eq('id', id)
      .eq('username', username)
      .select()
      .single();
    if (error) throw error;

    await logModAction({
      actor: req.mod.username,
      action: 'restriction_lifted',
      resourceType: 'account',
      resourceId: username,
      reason,
      detail: { restriction_id: id },
    });

    res.json({ ok: true, restriction: data });
  } catch (err) {
    console.error('[mod/accounts/lift]', err);
    res.status(500).json({ error: 'Failed to lift restriction.' });
  }
});

module.exports = router;
