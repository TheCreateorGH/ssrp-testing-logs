const permissionService = require('../services/permission.service');
const consoleService = require('../services/console.service');

async function execute(req, res) {
    const permissions = await permissionService.getUserPermissions(req.user.id, req.user.roleCode);
    const result = await consoleService.executeCommand(req.body?.command, req.body?.args, {
        session: req.session,
        permissions
    });
    res.json(result);
}

module.exports = { execute };
