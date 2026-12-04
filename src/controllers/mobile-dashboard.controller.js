const mobileDashboardService = require('../services/mobile-dashboard.service');

async function getConfig(req, res) {
    res.json({
        config: await mobileDashboardService.getForUser(req.user.id),
        actions: mobileDashboardService.QUICK_ACTIONS,
        grid: mobileDashboardService.GRID,
        maxTiles: mobileDashboardService.MAX_TILES
    });
}

async function saveConfig(req, res) {
    const config = await mobileDashboardService.saveForUser(req.user.id, req.body?.config);
    res.json({ config });
}

module.exports = { getConfig, saveConfig };
