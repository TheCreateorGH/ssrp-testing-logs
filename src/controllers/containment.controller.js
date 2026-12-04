const { getOverrides, clearOverride } = require('../services/containment.service');
const { readAllEvents, saveEvent } = require('../services/event.service');
const { getActiveSessionId } = require('../services/logsession.service');
const syncService = require('../services/sync.service');
const hub = require('../realtime/hub');
const { v4: uuidv4 } = require('uuid');

async function list(req, res) {
    res.json(await getOverrides());
}

async function setStatus(req, res) {
    const { status } = req.body || {};
    if (!['secure', 'breached'].includes(status)) {
        return res.status(400).json({ error: "status must be 'secure' or 'breached'." });
    }
    // Permission already checked by requirePermission('MANAGE:CONTAINMENT') at the route level.
    const scp = req.params.scp;
    const now = new Date().toISOString();
    const sessionId = await getActiveSessionId();
    const events = await readAllEvents();

    if (status === 'breached') {
        const event = {
            id: uuidv4(),
            type: 'BREACH',
            scp,
            incidentType: 'containment_breach',
            status: 'Containment Breach',
            source: 'CONTAINMENT-BOARD',
            sessionId,
            createdAt: now,
            updatedAt: now,
            loggedBy: req.session.name,
            loggedByRole: req.session.roleCode
        };
        const committed = await syncService.commitChange({
            resource: 'event',
            operation: 'create',
            id: event.id,
            actor: { userId: req.session.userId, name: req.session.name, roleCode: req.session.roleCode },
            originClientId: req.headers['x-client-id']
        }, async revision => {
            event.revision = revision;
            return saveEvent(event);
        });
        await hub.broadcast('event:created', { ...committed.result, _revision: committed.change.revision }, req.headers['x-client-id']);
    } else {
        const endings = new Set(
            events.filter(event => event.type === 'BREACH_END' && event.linkedEventId)
                .map(event => event.linkedEventId)
        );
        const active = events
            .filter(event => (event.type === 'BREACH' || event.type === 'CDC_RIOT') &&
                String(event.scp) === String(scp) && !endings.has(event.id))
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];

        const event = {
            id: uuidv4(),
            type: 'BREACH_END',
            scp,
            incidentType: active?.incidentType || 'containment_breach',
            linkedEventId: active?.id,
            status: active ? `${active.status || 'Containment Breach'} — Contained` : 'Subject contained',
            source: 'CONTAINMENT-BOARD',
            sessionId,
            createdAt: now,
            updatedAt: now,
            loggedBy: req.session.name,
            loggedByRole: req.session.roleCode
        };
        const committed = await syncService.commitChange({
            resource: 'event',
            operation: 'create',
            id: event.id,
            actor: { userId: req.session.userId, name: req.session.name, roleCode: req.session.roleCode },
            originClientId: req.headers['x-client-id']
        }, async revision => {
            event.revision = revision;
            return saveEvent(event);
        });
        await hub.broadcast('event:created', { ...committed.result, _revision: committed.change.revision }, req.headers['x-client-id']);
    }

    await clearOverride(scp);
    await hub.broadcast('containment:override', { scp, status: null, cleared: true }, req.headers['x-client-id']);
    res.json({ status, scp, setBy: req.session.name, setAt: now });
}

module.exports = { list, setStatus };
