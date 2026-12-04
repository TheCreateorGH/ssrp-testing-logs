const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs').promises;
const os = require('os');
const path = require('path');

const { createSyncStore } = require('../src/services/sync.service');
const { createContainmentStore } = require('../src/services/containment.service');

test('serializes revisions and retains replayable before/after history', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ssrp-sync-'));
    const store = createSyncStore({
        stateFile: path.join(directory, 'state.json'),
        historyFile: path.join(directory, 'history.jsonl')
    });

    test('containment override is removed after a new status is committed', async () => {
        const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ssrp-containment-'));
        const store = createContainmentStore(path.join(directory, 'overrides.json'));

        try {
            await store.setOverride('173', 'breached', 'Administrator');
            assert.equal((await store.getOverrides())['173'].status, 'breached');

            await store.clearOverride('173');
            assert.equal((await store.getOverrides())['173'], undefined);
        } finally {
            await fs.rm(directory, { recursive: true, force: true });
        }
    });

    try {
        const first = await store.commitChange(
            { resource: 'log', operation: 'create', id: 'log-1', actor: { name: 'A' } },
            async revision => ({ id: 'log-1', revision, value: 'first' })
        );
        const second = await store.commitChange(
            { resource: 'log', operation: 'update', id: 'log-1', before: first.result },
            async revision => ({ id: 'log-1', revision, value: 'second' })
        );

        assert.equal(first.change.revision, 1);
        assert.equal(second.change.revision, 2);
        assert.equal(await store.currentRevision(), 2);
        assert.deepEqual((await store.listChangesSince(1)).map(change => change.revision), [2]);
        assert.equal(second.change.before.value, 'first');
        assert.equal(second.change.after.value, 'second');
    } finally {
        await fs.rm(directory, { recursive: true, force: true });
    }
});
