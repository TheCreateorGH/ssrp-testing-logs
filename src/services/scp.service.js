const fs = require('fs').promises;
const { SCPS_FILE } = require('../config/paths');

/** Reads the SCP registry. Returns {} if the file is missing or invalid. */
async function readSCPs() {
    try {
        return JSON.parse(await fs.readFile(SCPS_FILE, 'utf8'));
    } catch {
        return {};
    }
}

async function writeSCPs(scps) {
    if (!scps || typeof scps !== 'object' || Array.isArray(scps)) {
        throw Object.assign(new Error('Invalid SCP package.'), { status: 400 });
    }
    await fs.writeFile(SCPS_FILE, JSON.stringify(scps, null, 2), 'utf8');
    return scps;
}

module.exports = { readSCPs, writeSCPs };
