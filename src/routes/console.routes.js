const { Router } = require('express');
const { asyncHandler } = require('../middleware/asyncHandler');
const { requirePermission } = require('../middleware/permission.middleware');
const ctrl = require('../controllers/console.controller');

const router = Router();

router.post('/execute', requirePermission('MANAGE:CONSOLE'), asyncHandler(ctrl.execute));

module.exports = router;
