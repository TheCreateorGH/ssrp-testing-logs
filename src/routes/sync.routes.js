const { Router } = require('express');
const { asyncHandler } = require('../middleware/asyncHandler');
const ctrl = require('../controllers/sync.controller');

const router = Router();

router.get('/', asyncHandler(ctrl.changes));

module.exports = router;
