// routes/mod/index.js
//
// requireMod runs ONCE here, before any sub-router. Every file in this
// directory can assume req.mod is populated and verified — no individual
// route file re-checks auth, and none of them should ever be mounted
// anywhere except through this router.
const express = require('express');
const { requireMod } = require('../../middleware/requireMod');

const router = express.Router();

router.use(requireMod);

router.use('/overview', require('./overview'));
router.use('/reports', require('./reports'));
router.use('/messages', require('./messages'));
router.use('/rights', require('./rights'));
router.use('/verification', require('./verification'));
router.use('/accounts', require('./accounts'));
router.use('/audit', require('./audit'));

module.exports = router;
