// server.js — FREQ Mod Site
//
// Route tree, by design:
//   /api/auth/*      → login/logout. Verifies FREQ credentials, checks
//                       moderator_roles, issues a mod_sessions cookie IF
//                       (and only if) the account is a real moderator.
//   /mod-api/*        → REAL moderation data. Gated by requireMod on
//                       every single request. Nothing here is reachable
//                       without a currently-active moderator_roles row.
//   /honeypot-api/*    → 100% fabricated fixtures. Does not import
//                       lib/supabase.js anywhere in its call graph.
//   /                 → static frontend. Client-side JS decides whether
//                       to render the real dashboard or the honeypot,
//                       based on isMod from /api/auth/login — but that's
//                       a UX routing choice, not the security boundary.
//                       The security boundary is requireMod, full stop.
require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');

const authRoutes = require('./routes/auth');
const modRoutes = require('./routes/mod/index');
const honeypotRoutes = require('./routes/honeypot/index');

const app = express();
app.set('trust proxy', 1); // Render sits behind a proxy — needed for secure cookies to work correctly

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.use('/api/auth', authRoutes);
app.use('/mod-api', modRoutes);
app.use('/honeypot-api', honeypotRoutes);

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[unhandled]', err);
  res.status(500).json({ error: 'Internal server error.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`[freq-mod-site] listening on ${PORT}`);
});
