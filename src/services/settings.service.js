const fs = require('fs').promises;
const { SETTINGS_FILE } = require('../config/paths');

const DEFAULT_SETTINGS = {
    site_title: '☣ SSRP — Test Log System v2',
    site_logo: '☣ SSRP',
    site_sub_logo: 'Test Log System — v2.0',
    default_researcher_name: '',
    default_researcher_rank: ''
};

/** Reads site settings. Returns DEFAULT_SETTINGS if the file is missing or invalid. */
async function readSettings() {
    try {
        return JSON.parse(await fs.readFile(SETTINGS_FILE, 'utf8'));
    } catch {
        return { ...DEFAULT_SETTINGS };
    }
}

async function writeSettings(settings) {
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        throw Object.assign(new Error('Invalid settings package.'), { status: 400 });
    }
    await fs.writeFile(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf8');
    return settings;
}

module.exports = { readSettings, writeSettings, DEFAULT_SETTINGS };
