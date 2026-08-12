// routes/mod/overview.js
const express = require('express');
const { supabase } = require('../../lib/supabase');
const router = express.Router();

// Cheap counts across every queue, for the landing dashboard. Every query
// here is scoped to open/pending states only — this route intentionally
// does not return full row contents, just counts, since it's the first
// thing rendered after login.
router.get('/', async (req, res) => {
  try {
    const [reports, messageReports, rightsHold, verificationPending, restrictionsActive] = await Promise.all([
      supabase.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('message_reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('rights_reviews').select('id', { count: 'exact', head: true }).in('status', ['hold', 'manual_review']),
      supabase.from('artist_verification_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('account_restrictions').select('id', { count: 'exact', head: true }).eq('active', true),
    ]);

    res.json({
      mod: { username: req.mod.username, roles: req.mod.roles },
      counts: {
        pendingReports: reports.count || 0,
        pendingMessageReports: messageReports.count || 0,
        rightsAwaitingReview: rightsHold.count || 0,
        verificationPending: verificationPending.count || 0,
        activeRestrictions: restrictionsActive.count || 0,
      },
    });
  } catch (err) {
    console.error('[mod/overview]', err);
    res.status(500).json({ error: 'Failed to load overview.' });
  }
});

module.exports = router;
