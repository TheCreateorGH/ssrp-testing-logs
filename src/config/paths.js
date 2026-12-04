const path = require('path');
const { existsSync, mkdirSync } = require('fs');

const ROOT_DIR = path.join(__dirname, '..', '..');

const DATA_DIR = path.join(ROOT_DIR, 'data');
const LOGS_DIR = path.join(ROOT_DIR, 'logs');
const EVENTS_DIR = path.join(ROOT_DIR, 'facility_logs');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const SCPS_FILE = path.join(DATA_DIR, 'scps.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const MOBILE_DASHBOARDS_FILE = path.join(DATA_DIR, 'mobile_dashboards.json');
const MOBILE_DASHBOARD_CONFIG_FILE = path.join(DATA_DIR, 'mobile_dashboard_config.json');
const SYNC_STATE_FILE = path.join(DATA_DIR, 'sync_state.json');
const CHANGE_HISTORY_FILE = path.join(DATA_DIR, 'change_history.jsonl');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

/** Ensure the directories the app writes to actually exist. Call once at boot. */
function ensureDirs() {
    [DATA_DIR, LOGS_DIR, EVENTS_DIR].forEach(dir => {
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    });
}

module.exports = {
    ROOT_DIR,
    DATA_DIR,
    LOGS_DIR,
    EVENTS_DIR,
    PUBLIC_DIR,
    SCPS_FILE,
    SETTINGS_FILE,
    MOBILE_DASHBOARDS_FILE,
    MOBILE_DASHBOARD_CONFIG_FILE,
    SYNC_STATE_FILE,
    CHANGE_HISTORY_FILE,
    SESSIONS_FILE,
    ensureDirs
};
