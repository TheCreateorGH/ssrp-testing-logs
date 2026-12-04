const { parseFrontmatter } = require('../utils/markdown');
const { readSCPs } = require('../services/scp.service');
const { saveLog } = require('../services/log.service');
const syncService = require('../services/sync.service');
const { clearOverrides } = require('../services/containment.service');
const hub = require('../realtime/hub');

async function importLog(req, res) {
    try {
        const content = req.body?.content || '';
        const log = parseFrontmatter(content);
        if (!log) return res.status(400).json({ error: 'Could not parse frontmatter' });

        if (log.viewClearance > req.session.clearance) {
            return res.status(403).json({ error: `Imported log requests clearance ${log.viewClearance}, higher than your session's clearance (${req.session.clearance}). Clamping is not permitted — adjust the frontmatter or import as a higher-clearance role.` });
        }

        const committed = await syncService.commitChange({
            resource: 'log',
            operation: 'import',
            id: log.id,
            actor: {
                userId: req.session.userId,
                name: req.session.name,
                roleCode: req.session.roleCode
            },
            originClientId: req.headers['x-client-id']
        }, async revision => {
            log.revision = revision;
            return saveLog(log, await readSCPs());
        });
        for (const { scp } of await clearOverrides([committed.result.scp, ...(committed.result.crossScps || [])])) {
            await hub.broadcast('containment:override', { scp, status: null, cleared: true }, req.headers['x-client-id']);
        }
        await hub.broadcast('log:upsert', { ...committed.result, _revision: committed.change.revision }, req.headers['x-client-id']);
        res.json({ success: true, log: committed.result, revision: committed.change.revision });
    } catch (e) {
        // Any failure here (bad YAML, bad payload shape) is a client
        // data problem, not a server fault — always 400.
        res.status(400).json({ error: e.message });
    }
}

module.exports = { importLog };
