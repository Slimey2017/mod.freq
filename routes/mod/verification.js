// routes/mod/verification.js
const express = require('express');
const { supabase } = require('../../lib/supabase');
const { logModAction } = require('../../lib/audit');
const router = express.Router();

router.get('/queue', async (req, res) => {
  const status = req.query.status || 'pending';
  try {
    const { data, error } = await supabase
      .from('artist_verification_requests')
      .select('id, applicant_username, role, stage_name, legal_name, status, risk_score, created_at, contact_email_domain_risk')
      .eq('status', status)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) throw error;
    res.json({ items: data || [] });
  } catch (err) {
    console.error('[mod/verification/queue]', err);
    res.status(500).json({ error: 'Failed to load verification queue.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('artist_verification_requests')
      .select('*')
      .eq('id', req.params.id)
      .single();
    if (error) throw error;
    // Deliberately not returning raw file bytes here — document viewing
    // should go through FREQ's existing decrypted-document-viewer flow,
    // not be re-implemented in this route.
    res.json({ request: data });
  } catch (err) {
    console.error('[mod/verification/:id]', err);
    res.status(404).json({ error: 'Request not found.' });
  }
});

router.post('/:id/decide', async (req, res) => {
  const { id } = req.params;
  const { decision, reason } = req.body || {};
  const validDecisions = ['approved', 'rejected'];
  if (!validDecisions.includes(decision)) {
    return res.status(400).json({ error: `decision must be one of: ${validDecisions.join(', ')}` });
  }
  try {
    const { data, error } = await supabase
      .from('artist_verification_requests')
      .update({
        status: decision,
        decision,
        decision_reason: reason || null,
        decision_by: req.mod.username,
        decision_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;

    await logModAction({
      actor: req.mod.username,
      action: `verification_${decision}`,
      resourceType: 'artist_verification_request',
      resourceId: id,
      reason,
      detail: { applicant: data?.applicant_username },
    });

    res.json({ ok: true, request: data });
  } catch (err) {
    console.error('[mod/verification/decide]', err);
    res.status(500).json({ error: 'Failed to record decision.' });
  }
});

module.exports = router;
