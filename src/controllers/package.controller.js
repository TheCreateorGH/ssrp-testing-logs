const packages = require('../services/package.service');
const permissionService = require('../services/permission.service');

async function allowed(req, action) {
    return permissionService.hasPermission(req.user.id, req.user.roleCode, action);
}

async function exportPackage(req, res) {
    const scope = req.body?.scope || 'logs';
    if (scope === 'logs' && !(await allowed(req, 'EXPORT:TEST'))) return res.status(403).json({ error: 'Missing permission: EXPORT:TEST' });
    if (scope === 'events' && !(await allowed(req, 'VIEW:EVENT'))) return res.status(403).json({ error: 'Missing permission: VIEW:EVENT' });
    if ((scope === 'settings' || scope === 'full') && req.session.roleCode !== 'ADMIN') return res.status(403).json({ error: 'Administrator permission required.' });
    res.json(await packages.exportPackage(scope, { ids: req.body?.ids }));
}

async function preview(req, res) {
    const result = await packages.previewPackage(req.body?.package, req.session);
    if (result.kind === 'full' && req.session.roleCode !== 'ADMIN') return res.status(403).json({ error: 'Administrator permission required.' });
    res.json(result);
}

async function importPackage(req, res) {
    const decoded = packages.decodePackage(req.body?.package);
    const kind = decoded.payload.kind;
    if (kind === 'full' || kind === 'settings') {
        if (req.session.roleCode !== 'ADMIN') return res.status(403).json({ error: 'Administrator permission required.' });
        if (kind === 'full' && req.body?.confirmed !== true) return res.status(400).json({ error: 'Full snapshot import requires confirmation.' });
    }
    if ((kind === 'logs' || kind === 'events') && !(await allowed(req, 'IMPORT:TEST'))) {
        return res.status(403).json({ error: 'Missing permission: IMPORT:TEST' });
    }
    const result = await packages.importPackage(req.body?.package, req, req.body?.conflictPolicy || 'prompt');
    res.json({ success: true, imported: result });
}

module.exports = { exportPackage, preview, importPackage };
