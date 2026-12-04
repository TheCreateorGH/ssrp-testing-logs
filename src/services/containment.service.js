const fs = require('fs').promises;
const path = require('path');
const { DATA_DIR } = require('../config/paths');

const FILE = path.join(DATA_DIR, 'containment_overrides.json');

function createContainmentStore(file = FILE) {
    async function readAll() {
        try {
            return JSON.parse(await fs.readFile(file, 'utf8'));
        } catch (error) {
            if (error.code === 'ENOENT') return {};
            return {};
        }
    }

    async function writeAll(data) {
        await fs.writeFile(file, JSON.stringify(data, null, 2), 'utf8');
    }

    async function getOverrides() {
        return readAll();
    }

    async function setOverride(scp, status, setBy) {
        const all = await readAll();
        all[scp] = { status, setBy, setAt: new Date().toISOString() };
        await writeAll(all);
        return all[scp];
    }

    async function clearOverride(scp) {
        const all = await readAll();
        if (!Object.prototype.hasOwnProperty.call(all, scp)) return null;
        const cleared = all[scp];
        delete all[scp];
        await writeAll(all);
        return cleared;
    }

    async function clearOverrides(scps) {
        const unique = [...new Set((scps || []).map(String).filter(Boolean))];
        const cleared = [];
        for (const scp of unique) {
            const override = await clearOverride(scp);
            if (override) cleared.push({ scp, override });
        }
        return cleared;
    }

    return { getOverrides, setOverride, clearOverride, clearOverrides };
}

const defaultStore = createContainmentStore();

module.exports = {
    ...defaultStore,
    createContainmentStore
};
