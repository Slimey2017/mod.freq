// routes/mod/messages.js
const express = require('express');
const { supabase } = require('../../lib/supabase');
const { logModAction } = require('../../lib/audit');
const router = express.Router();

router.get('/reports', async (req, res) => {
  const status = req.query.status || 'pending';
  try {
    const { data, error } = await supabase
      .from('message_reports')
      .select('*')
      .eq('status', status)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) throw error;
    res.json({ items: data || [] });
  } catch (err) {
    console.error('[mod/messages/reports]', err);
    res.status(500).json({ error: 'Failed to load message reports.' });
  }
});

// Actions: warn, mute, restrict_dms, ban — mirrors existing
// moderation_message_actions.action values already used by FREQ itself.
router.post('/reports/:id/action', async (req, res) => {
  const { id } = req.params;
  const { action, targetUsername, reason, privateNote } = req.body || {};
  const validActions = ['dismiss', 'warn', 'mute', 'restrict_dms', 'ban'];
  if (!validActions.includes(action)) {
    return res.status(400).json({ error: `action must be one of: ${validActions.join(', ')}` });
  }
  try {
    const { data: report, error: reportErr } = await supabase
      .from('message_reports')
      .update({
        status: action === 'dismiss' ? 'dismissed' : 'resolved',
        resolved_at: new Date().toISOString(),
        assigned_to: req.mod.username,
      })
      .eq('id', id)
      .select()
      .single();
    if (reportErr) throw reportErr;

    if (action !== 'dismiss') {
      const { error: actionErr } = await supabase.from('moderation_message_actions').insert({
        conversation_id: report?.conversation_id,
        message_id: report?.message_id,
        target_username: targetUsername || report?.reported_username,
        actor_username: req.mod.username,
        action,
        reason: reason || null,
        private_note: privateNote || null,
      });
      if (actionErr) throw actionErr;
    }

    await logModAction({
      actor: req.mod.username,
      action: `message_report_${action}`,
      resourceType: 'message_report',
      resourceId: id,
      reason,
      detail: { targetUsername: targetUsername || report?.reported_username },
    });

    res.json({ ok: true, report });
  } catch (err) {
    console.error('[mod/messages/action]', err);
    res.status(500).json({ error: 'Failed to apply action.' });
  }
});

module.exports = router;
