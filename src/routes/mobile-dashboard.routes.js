const { Router } = require('express');
const { asyncHandler } = require('../middleware/asyncHandler');
const controller = require('../controllers/mobile-dashboard.controller');

const router = Router();

router.get('/', asyncHandler(controller.getConfig));
router.put('/', asyncHandler(controller.saveConfig));

module.exports = router;
