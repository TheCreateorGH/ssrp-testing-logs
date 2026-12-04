const { Router } = require('express');
const { asyncHandler } = require('../middleware/asyncHandler');
const ctrl = require('../controllers/package.controller');

const router = Router();
router.post('/export', asyncHandler(ctrl.exportPackage));
router.post('/preview', asyncHandler(ctrl.preview));
router.post('/import', asyncHandler(ctrl.importPackage));

module.exports = router;
