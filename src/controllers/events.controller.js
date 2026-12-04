const { v4: uuidv4 } = require('uuid');
const { readAllEvents, saveEvent, deleteEventFile } = require('../services/event.service');
const permissionService = require('../services/permission.service');
const { getActiveSessionId } = require('../services/logsession.service');
const syncService = require('../services/sync.service');
const { clearOverrides } = require('../services/containment.service');
const hub = require('../realtime/hub');

function actor(req) {
    return {
        userId: req.session.userId,
        name: req.session.name,
        roleCode: req.session.roleCode
    };
}

/** Facility-event type -> the granular action required to log it.
 *  Event types with no entry here (e.g. plain manual entries, if ever
 *  posted through this endpoint) are allowed for any authenticated user. */
const TYPE_TO_ACTION = {
    BREACH: 'MANAGE:BREACH',
    BREACH_END: 'MANAGE:BREACH_END',
    CDC_RIOT: 'MANAGE:CDC_RIOT',
    ALARM: 'MANAGE:ALARM',
    THREAT: 'MANAGE:THREAT',
    CDC: 'MANAGE:CDC',
    BROADCAST: 'MANAGE:BROADCAST',
    WARHEAD: 'MANAGE:WARHEADS'
};

async function listEvents(req, res) {
    res.json(await readAllEvents());
}

async function createEvent(req, res) {
    const type = req.body.type;
    const action = TYPE_TO_ACTION[type];
    if (action) {
        console.debug(`[PERM] checking "${action}" for ${req.user.username} (event type ${type})`);
        const allowed = await permissionService.hasPermission(req.user.id, req.user.roleCode, action);
        if (!allowed) {
            console.warn(`[PERM] DENIED "${action}" for ${req.user.username} (${req.user.roleCode})`);
            return res.status(403).json({ error: `Missing permission: ${action}` });
        }
    }
    const id = uuidv4();
    const now = new Date().toISOString();
    const sessionId = req.body.sessionId || await getActiveSessionId();
    const event = { ...req.body, id, createdAt: now, updatedAt: now, sessionId, loggedBy: req.session.name, loggedByRole: req.session.roleCode };
    const committed = await syncService.commitChange({
        resource: 'event',
        operation: 'create',
        id,
        actor: actor(req),
        originClientId: req.headers['x-client-id']
    }, async revision => {
        event.revision = revision;
        return saveEvent(event);
    });
    const saved = committed.result;
    if (['BREACH', 'BREACH_END', 'CDC_RIOT'].includes(saved.type) && saved.scp) {
        for (const { scp } of await clearOverrides([saved.scp])) {
            await hub.broadcast('containment:override', { scp, status: null, cleared: true }, req.headers['x-client-id']);
        }
    }
    await hub.broadcast('event:created', { ...saved, _revision: committed.change.revision }, req.headers['x-client-id']);
    res.status(201).json(saved);
}

async function removeEvent(req, res) {
    const existing = (await readAllEvents()).find(event => event.id === req.params.id);
    if (!existing) {
        return res.status(404).json({ error: 'Not found' });
    }
    const committed = await syncService.commitChange({
        resource: 'event',
        operation: 'delete',
        id: req.params.id,
        before: existing,
        actor: actor(req),
        originClientId: req.headers['x-client-id']
    }, async () => {
        if (!await deleteEventFile(req.params.id)) {
            const error = new Error('Not found');
            error.status = 404;
            throw error;
        }
        return null;
    });
    if (['BREACH', 'BREACH_END', 'CDC_RIOT'].includes(existing.type) && existing.scp) {
        for (const { scp } of await clearOverrides([existing.scp])) {
            await hub.broadcast('containment:override', { scp, status: null, cleared: true }, req.headers['x-client-id']);
        }
    }
    await hub.broadcast('event:deleted', { id: req.params.id, _revision: committed.change.revision }, req.headers['x-client-id']);
    res.json({ deleted: true, revision: committed.change.revision });
}

module.exports = { listEvents, createEvent, removeEvent };
