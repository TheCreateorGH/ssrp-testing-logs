const syncService = require('../services/sync.service');
const permissionService = require('../services/permission.service');
const { audienceFor } = require('../realtime/visibility');

function payloadFor(change) {
    if (change.operation === 'delete') {
        return {
            id: change.id,
            _revision: change.revision,
            _visibility: {
                viewClearance: change.before?.viewClearance,
                roleOverrides: change.before?.roleOverrides
            }
        };
    }
    return { ...(change.after || {}), _revision: change.revision };
}

async function changes(req, res) {
    const since = Number(req.query.since || 0);
    if (!Number.isInteger(since) || since < 0) {
        return res.status(400).json({ error: 'since must be a non-negative integer.' });
    }

    const permissions = await permissionService.getUserPermissions(req.user.id, req.user.roleCode);
    const context = { session: req.session, permissions };
    const all = await syncService.listChangesSince(since);
    const visible = all.filter(change => {
        const event = change.resource === 'log'
            ? (change.operation === 'delete' ? 'log:deleted' : 'log:upsert')
            : (change.operation === 'delete' ? 'event:deleted' : 'event:created');
        return audienceFor(event, payloadFor(change))(context);
    }).map(change => ({
        revision: change.revision,
        resource: change.resource,
        operation: change.operation,
        id: change.id,
        event: change.resource === 'log'
            ? (change.operation === 'delete' ? 'log:deleted' : 'log:upsert')
            : (change.operation === 'delete' ? 'event:deleted' : 'event:created'),
        payload: payloadFor(change),
        actor: change.actor,
        committedAt: change.committedAt
    }));

    res.json({
        since,
        revision: await syncService.currentRevision(),
        changes: visible
    });
}

module.exports = { changes };
