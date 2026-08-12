// routes/honeypot/index.js
//
// STRICT RULE: this file and everything it imports must NEVER import
// lib/supabase.js, never reference a real username/report/DM/rights
// review, and never share a handler function with routes/mod/*. This is
// enforced by convention + this comment, not by a linter, so if you're
// editing this file: do not add a database call here. Ever. If you need
// real data for a real feature, it belongs under routes/mod/, behind
// requireMod.
//
// Also: route names, field names, and response shapes here are
// deliberately NOT mirrored from the real /mod-api/* routes, so a probe
// poking at this surface doesn't learn the real API's shape either.
const express = require('express');
const router = express.Router();

// A single fabricated "pending report" shown to anyone who isn't a real
// mod. This is a hardcoded fixture — not a query, not a template pulled
// from real data, just a literal object.
const FAKE_REPORT = {
  ticketRef: 'HP-0042',
  from: 'MrBeast392',
  subject: 'possible violation',
  preview: 'this user posted something sus...',
  receivedLabel: 'a little while ago',
};

router.get('/queue', (req, res) => {
  // Static, fake, always the same. No pagination, no filters, no DB.
  res.json({
    items: [FAKE_REPORT],
    note: 'queue',
  });
});

router.post('/queue/:ticketRef/open', (req, res) => {
  if (req.params.ticketRef === FAKE_REPORT.ticketRef) {
    return res.json({ trigger: 'chaos' });
  }
  return res.json({ trigger: 'error969' });
});

router.get('/error969', (req, res) => {
  res.status(200).json({
    code: 969,
    message: 'ERROR 969',
  });
});

module.exports = router;
