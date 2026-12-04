const crypto = require('crypto');
const zlib = require('zlib');

const { readAllLogs, readLog, saveLog } = require('./log.service');
const { readAllEvents, readEvent, saveEvent } = require('./event.service');
const { readSettings, writeSettings } = require('./settings.service');
const { readSCPs, writeSCPs } = require('./scp.service');
const syncService = require('./sync.service');
const { normalizeLog } = require('../utils/normalize');
const hub = require('../realtime/hub');

const PACKAGE_MAGIC = 'SSRP-PACKAGE';
const PACKAGE_VERSION = 1;
const MAX_PACKAGE_CHARS = 12 * 1024 * 1024;

function checksum(payload) {
    return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function encodePackage(payload) {
    const envelope = {
        magic: PACKAGE_MAGIC,
        version: PACKAGE_VERSION,
        createdAt: new Date().toISOString(),
        sourceVersion: '2.0.0',
        payload,
        checksum: checksum(payload)
    };
    return zlib.gzipSync(Buffer.from(JSON.stringify(envelope), 'utf8'), { level: 9 }).toString('base64');
}

function decodePackage(encoded) {
    if (typeof encoded !== 'string') throw Object.assign(new Error('Package must be a string.'), { status: 400 });
    const compact = encoded.replace(/\s/g, '');
    if (!compact) throw Object.assign(new Error('Package is empty.'), { status: 400 });
    if (compact.length > MAX_PACKAGE_CHARS) throw Object.assign(new Error('Package is too large.'), { status: 413 });
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) throw Object.assign(new Error('Package is not valid Base64.'), { status: 400 });

    let envelope;
    try {
        envelope = JSON.parse(zlib.gunzipSync(Buffer.from(compact, 'base64')).toString('utf8'));
    } catch {
        throw Object.assign(new Error('Package is not a valid compressed SSRP payload.'), { status: 400 });
    }
    if (envelope.magic !== PACKAGE_MAGIC) throw Object.assign(new Error('Not an SSRP package.'), { status: 400 });
    if (envelope.version !== PACKAGE_VERSION) throw Object.assign(new Error(`Unsupported package version: ${envelope.version}.`), { status: 400 });
    if (!envelope.payload || typeof envelope.payload !== 'object') throw Object.assign(new Error('Package payload is missing.'), { status: 400 });
    if (envelope.checksum !== checksum(envelope.payload)) throw Object.assign(new Error('Package checksum mismatch.'), { status: 400 });
    return envelope;
}

async function buildPayload(scope, options = {}) {
    const selectedIds = Array.isArray(options.ids) ? new Set(options.ids.map(String)) : null;
    if (scope === 'logs' || scope === 'full') {
        const logs = await readAllLogs();
        return scope === 'logs'
            ? { kind: 'logs', logs: selectedIds ? logs.filter(log => selectedIds.has(log.id)) : logs }
            : {
                kind: 'full',
                logs,
                events: await readAllEvents(),
                settings: await readSettings(),
                scps: await readSCPs()
            };
    }
    if (scope === 'events') {
        const events = await readAllEvents();
        return { kind: 'events', events: selectedIds ? events.filter(event => selectedIds.has(event.id)) : events };
    }
    if (scope === 'settings') {
        return { kind: 'settings', settings: await readSettings(), scps: await readSCPs() };
    }
    throw Object.assign(new Error('Unknown package scope.'), { status: 400 });
}

async function exportPackage(scope, options = {}) {
    const payload = await buildPayload(scope, options);
    return {
        package: encodePackage(payload),
        summary: {
            kind: payload.kind,
            logs: payload.logs?.length || 0,
            events: payload.events?.length || 0,
            settings: !!payload.settings,
            scps: payload.scps ? Object.keys(payload.scps).length : 0
        }
    };
}

async function previewPackage(encoded, session) {
    const envelope = decodePackage(encoded);
    const payload = envelope.payload;
    const conflicts = [];

    for (const log of payload.logs || []) {
        if (await readLog(log.id)) conflicts.push({ type: 'log', id: log.id });
    }
    for (const event of payload.events || []) {
        if (await readEvent(event.id)) conflicts.push({ type: 'event', id: event.id });
    }
    return {
        kind: payload.kind,
        version: envelope.version,
        createdAt: envelope.createdAt,
        counts: {
            logs: payload.logs?.length || 0,
            events: payload.events?.length || 0,
            settings: !!payload.settings
        },
        conflicts
    };
}

async function importPackage(encoded, req, policy = 'prompt') {
    const envelope = decodePackage(encoded);
    const payload = envelope.payload;
    if (!['replace', 'skip', 'prompt'].includes(policy)) throw Object.assign(new Error('Invalid conflict policy.'), { status: 400 });

    const actor = {
        userId: req.session.userId,
        name: req.session.name,
        roleCode: req.session.roleCode
    };
    const scps = payload.scps || await readSCPs();
    const imported = { logs: 0, events: 0, settings: 0, skipped: 0 };

    for (const rawLog of payload.logs || []) {
        const normalized = normalizeLog(rawLog);
        if (!normalized) continue;
        if (normalized.viewClearance > req.session.clearance) {
            throw Object.assign(new Error(`Imported log "${normalized.id}" requires clearance ${normalized.viewClearance}; current session is clearance ${req.session.clearance}.`), { status: 403 });
        }
        const existing = await readLog(normalized.id);
        if (existing && policy === 'skip') {
            imported.skipped++;
            continue;
        }
        if (existing && policy === 'prompt') {
            throw Object.assign(new Error(`Conflict at log ${normalized.id}. Re-submit with replace or skip policy after preview.`), { status: 409, conflict: { type: 'log', id: normalized.id } });
        }
        const committed = await syncService.commitChange({
            resource: 'log',
            operation: existing ? 'update' : 'create',
            id: normalized.id,
            before: existing || null,
            actor,
            originClientId: req.headers['x-client-id']
        }, async revision => {
            normalized.revision = revision;
            return saveLog(normalized, scps);
        });
        await hub.broadcast('log:upsert', { ...committed.result, _revision: committed.change.revision }, req.headers['x-client-id']);
        imported.logs++;
    }

    for (const rawEvent of payload.events || []) {
        if (!rawEvent?.id) continue;
        const existing = await readEvent(rawEvent.id);
        if (existing && policy === 'skip') {
            imported.skipped++;
            continue;
        }
        if (existing && policy === 'prompt') {
            throw Object.assign(new Error(`Conflict at event ${rawEvent.id}. Re-submit with replace or skip policy after preview.`), { status: 409, conflict: { type: 'event', id: rawEvent.id } });
        }
        const event = { ...rawEvent, updatedAt: new Date().toISOString(), sessionId: rawEvent.sessionId || null };
        const committed = await syncService.commitChange({
            resource: 'event',
            operation: existing ? 'update' : 'create',
            id: event.id,
            before: existing || null,
            actor,
            originClientId: req.headers['x-client-id']
        }, async revision => {
            event.revision = revision;
            return saveEvent(event);
        });
        await hub.broadcast('event:created', { ...committed.result, _revision: committed.change.revision }, req.headers['x-client-id']);
        imported.events++;
    }

    if (payload.settings) {
        await writeSettings(payload.settings);
        imported.settings = 1;
    }
    if (payload.kind === 'full' && payload.scps) {
        await writeSCPs(payload.scps);
    }
    return imported;
}

module.exports = {
    PACKAGE_MAGIC,
    PACKAGE_VERSION,
    encodePackage,
    decodePackage,
    exportPackage,
    previewPackage,
    importPackage
};
