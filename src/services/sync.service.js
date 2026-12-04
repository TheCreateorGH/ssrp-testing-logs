const fs = require('fs').promises;

const { SYNC_STATE_FILE, CHANGE_HISTORY_FILE } = require('../config/paths');

function createSyncStore({ stateFile = SYNC_STATE_FILE, historyFile = CHANGE_HISTORY_FILE } = {}) {
    let writeChain = Promise.resolve();

    async function readState() {
        try {
            const state = JSON.parse(await fs.readFile(stateFile, 'utf8'));
            return { revision: Number.isInteger(state.revision) ? state.revision : 0 };
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            return { revision: 0 };
        }
    }

    async function writeState(state) {
        const temporary = `${stateFile}.tmp`;
        await fs.writeFile(temporary, JSON.stringify(state, null, 2), 'utf8');
        await fs.rename(temporary, stateFile);
    }

    async function appendHistory(change) {
        await fs.appendFile(historyFile, `${JSON.stringify(change)}\n`, 'utf8');
    }

/**
 * Serializes a record write and its history entry. The callback receives the
 * revision that will be visible to clients, so the record and history agree.
 */
    function commitChange(change, persist) {
        const job = writeChain.then(async () => {
            const state = await readState();
            const revision = state.revision + 1;
            const result = await persist(revision);
            const committed = {
                revision,
                resource: change.resource,
                operation: change.operation,
                id: change.id,
                before: change.before ?? null,
                after: result ?? change.after ?? null,
                actor: change.actor || null,
                originClientId: change.originClientId || null,
                committedAt: new Date().toISOString()
            };
            await appendHistory(committed);
            await writeState({ revision });
            return { result, change: committed };
        });
        writeChain = job.catch(() => {});
        return job;
    }

    async function currentRevision() {
        return (await readState()).revision;
    }

    async function listChangesSince(since = 0) {
        const start = Number.isInteger(Number(since)) ? Number(since) : 0;
        try {
            const content = await fs.readFile(historyFile, 'utf8');
            return content.split('\n')
                .filter(Boolean)
                .map(line => JSON.parse(line))
                .filter(change => change.revision > start);
        } catch (error) {
            if (error.code === 'ENOENT') return [];
            throw error;
        }
    }

    return { commitChange, currentRevision, listChangesSince };
}

module.exports = {
    ...createSyncStore(),
    createSyncStore
};
