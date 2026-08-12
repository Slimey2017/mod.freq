// routes/mod/reports.js
const express = require('express');
const { supabase } = require('../../lib/supabase');
const { logModAction } = require('../../lib/audit');
const router = express.Router();

router.get('/', async (req, res) => {
  const status = req.query.status || 'pending';
  try {
    const { data, error } = await supabase
      .from('reports')
      .select('*')
      .eq('status', status)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) throw error;
    res.json({ items: data || [] });
  } catch (err) {
    console.error('[mod/reports]', err);
    res.status(500).json({ error: 'Failed to load reports.' });
  }
});

router.post('/:id/resolve', async (req, res) => {
  const { id } = req.params;
  const { outcome, note } = req.body || {};
  const validOutcomes = ['actioned', 'dismissed'];
  if (!validOutcomes.includes(outcome)) {
    return res.status(400).json({ error: `outcome must be one of: ${validOutcomes.join(', ')}` });
  }
  try {
    const { data, error } = await supabase
      .from('reports')
      .update({
        status: outcome === 'actioned' ? 'resolved' : 'dismissed',
        reviewed_at: new Date().toISOString(),
        reviewed_by: req.mod.username,
      })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;

    await logModAction({
      actor: req.mod.username,
      action: `report_${outcome}`,
      resourceType: 'report',
      resourceId: id,
      reason: note,
      detail: { target_type: data?.target_type, target_id: data?.target_id },
    });

    res.json({ ok: true, report: data });
  } catch (err) {
    console.error('[mod/reports/resolve]', err);
    res.status(500).json({ error: 'Failed to resolve report.' });
  }
});

module.exports = router;
