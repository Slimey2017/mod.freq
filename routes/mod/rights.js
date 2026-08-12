// routes/mod/rights.js
const express = require('express');
const { supabase } = require('../../lib/supabase');
const { logModAction } = require('../../lib/audit');
const router = express.Router();

// Decision states this workspace deals in (mirrors rights_reviews.status /
// decision_code as already defined in FREQ's own rightsProtection.js):
//   approved | hold | manual_review | rejected | blocked
const REVIEWABLE_STATUSES = ['hold', 'manual_review'];

router.get('/queue', async (req, res) => {
  const status = req.query.status;
  try {
    let query = supabase.from('rights_reviews').select('*').order('created_at', { ascending: true }).limit(100);
    query = status ? query.eq('status', status) : query.in('status', REVIEWABLE_STATUSES);
    const { data, error } = await query;
    if (error) throw error;
    res.json({ items: data || [] });
  } catch (err) {
    console.error('[mod/rights/queue]', err);
    res.status(500).json({ error: 'Failed to load rights review queue.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase.from('rights_reviews').select('*').eq('id', req.params.id).single();
    if (error) throw error;
    res.json({ review: data });
  } catch (err) {
    console.error('[mod/rights/:id]', err);
    res.status(404).json({ error: 'Review not found.' });
  }
});

router.post('/:id/decide', async (req, res) => {
  const { id } = req.params;
  const { decision, note } = req.body || {};
  const validDecisions = ['approved', 'rejected', 'blocked'];
  if (!validDecisions.includes(decision)) {
    return res.status(400).json({ error: `decision must be one of: ${validDecisions.join(', ')}` });
  }
  try {
    const { data: before, error: beforeErr } = await supabase
      .from('rights_reviews').select('status').eq('id', id).single();
    if (beforeErr) throw beforeErr;

    const { data, error } = await supabase
      .from('rights_reviews')
      .update({
        status: decision,
        reviewer_note: note || null,
        reviewed_by: req.mod.username,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;

    await supabase.from('rights_audit_log').insert({
      review_id: id,
      actor: req.mod.username,
      action: `mod_decision_${decision}`,
      from_status: before?.status,
      to_status: decision,
      detail: { note: note || null, source: 'mod_site' },
    });

    await logModAction({
      actor: req.mod.username,
      action: `rights_${decision}`,
      resourceType: 'rights_review',
      resourceId: id,
      reason: note,
      detail: { from_status: before?.status },
    });

    res.json({ ok: true, review: data });
  } catch (err) {
    console.error('[mod/rights/decide]', err);
    res.status(500).json({ error: 'Failed to record decision.' });
  }
});

module.exports = router;
