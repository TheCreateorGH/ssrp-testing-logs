const { pullDue } = require('../services/schedule.service');
const { readSCPs } = require('../services/scp.service');
const { saveLog } = require('../services/log.service');
const { normalizeLog } = require('../utils/normalize');
const syncService = require('../services/sync.service');
const { clearOverrides } = require('../services/containment.service');
const hub = require('./hub');

const POLL_MS = 30000;

async function tick() {
    let due;
    try {
        due = await pullDue();
    } catch (err) {
        console.error('Scheduler: failed to read due schedules', err);
        return;
    }
    if (!due.length) return;

    const scps = await readSCPs();
    for (const schedule of due) {
        const now = new Date().toISOString();
        const draftLog = normalizeLog({
            scp: schedule.scp,
            personnel: schedule.personnel,
            researcherName: schedule.createdBy || '',
            notes: `Auto-generated from scheduled test${schedule.notes ? ` — ${schedule.notes}` : ''}.`,
            createdAt: now,
            updatedAt: now
        });
        try {
            const committed = await syncService.commitChange({
                resource: 'log',
                operation: 'scheduled-create',
                id: draftLog.id,
                actor: { name: 'SYSTEM', roleCode: 'SYSTEM' }
            }, async revision => {
                draftLog.revision = revision;
                return saveLog(draftLog, scps);
            });
            for (const { scp } of await clearOverrides([committed.result.scp, ...(committed.result.crossScps || [])])) {
                await hub.broadcast('containment:override', { scp, status: null, cleared: true }, null);
            }
            await hub.broadcast('log:upsert', { ...committed.result, _revision: committed.change.revision }, null);
            await hub.broadcast('schedule:due', { schedule, logId: draftLog.id }, null);
        } catch (err) {
            console.error('Scheduler: failed to create draft log for schedule', schedule.id, err);
        }
    }
}

function start() {
    tick();
    setInterval(tick, POLL_MS);
}

module.exports = { start };
