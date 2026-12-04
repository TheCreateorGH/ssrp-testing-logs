const fs = require('fs');
const fsp = fs.promises;
const {
    MOBILE_DASHBOARDS_FILE,
    MOBILE_DASHBOARD_CONFIG_FILE
} = require('../config/paths');
const { readSCPs } = require('./scp.service');

const DASHBOARD_CONFIG = JSON.parse(fs.readFileSync(MOBILE_DASHBOARD_CONFIG_FILE, 'utf8'));
if (!DASHBOARD_CONFIG || typeof DASHBOARD_CONFIG !== 'object' || Array.isArray(DASHBOARD_CONFIG) ||
    !DASHBOARD_CONFIG.grid || typeof DASHBOARD_CONFIG.grid !== 'object' ||
    !Number.isSafeInteger(DASHBOARD_CONFIG.grid.columns) || DASHBOARD_CONFIG.grid.columns < 1 ||
    !Number.isSafeInteger(DASHBOARD_CONFIG.grid.rows) || DASHBOARD_CONFIG.grid.rows < 1 ||
    !Number.isSafeInteger(DASHBOARD_CONFIG.maxTiles) || DASHBOARD_CONFIG.maxTiles < 0 ||
    Object.keys(DASHBOARD_CONFIG).some(key => !['grid', 'maxTiles'].includes(key)) ||
    Object.keys(DASHBOARD_CONFIG.grid).some(key => !['columns', 'rows'].includes(key))) {
    throw new Error(`Invalid mobile dashboard configuration in ${MOBILE_DASHBOARD_CONFIG_FILE}.`);
}

const GRID = Object.freeze({ ...DASHBOARD_CONFIG.grid });
const MAX_TILES = DASHBOARD_CONFIG.maxTiles;
const TILE_SIZES = {
    small: { columns: 1, rows: 1 },
    wide: { columns: 2, rows: 1 },
    tall: { columns: 1, rows: 2 },
    large: { columns: 2, rows: 2 }
};

const QUICK_ACTIONS = {
    alarm: {
        label: 'Set alarm',
        permission: 'MANAGE:ALARM',
        argument: { name: 'value', label: 'Alarm state', type: 'select', options: ['None', 'Class-D', 'Chaos Insurgency', 'Breach', 'Site Lockdown'] }
    },
    threat: {
        label: 'Set threat',
        permission: 'MANAGE:THREAT',
        argument: { name: 'value', label: 'Threat level', type: 'select', options: ['Low', 'Medium', 'High'] }
    },
    cdc: {
        label: 'CDC status',
        permission: 'MANAGE:CDC',
        argument: { name: 'value', label: 'CDC status', type: 'select', options: ['On', 'Off'] }
    },
    breach: {
        label: 'Log breach',
        permission: 'MANAGE:BREACH',
        argument: { name: 'scp', label: 'SCP number', type: 'scp' }
    },
    cdcRiot: {
        label: 'Log Class-D riot',
        permission: 'MANAGE:CDC_RIOT'
    },
    cdcRiotEnd: {
        label: 'End Class-D riot',
        permission: 'MANAGE:BREACH_END'
    },
    warhead: {
        label: 'Warhead',
        permission: 'MANAGE:WARHEADS',
        argument: {
            name: 'key',
            label: 'Warhead action',
            type: 'select',
            options: ['initialized', 'surface_sealed', 'exploded', 'autonuke']
        }
    },
    broadcast: {
        label: 'Broadcast',
        permission: 'MANAGE:BROADCAST',
        argument: { name: 'message', label: 'Broadcast message', type: 'text', maxLength: 1000 }
    }
};

function invalid(message) {
    return Object.assign(new Error(message), { status: 400 });
}

function validateArgs(action, args) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
        throw invalid('Each tile must have an argument object.');
    }
    const definition = QUICK_ACTIONS[action];
    const arg = definition.argument;
    const allowedKeys = arg ? [arg.name] : [];
    if (Object.keys(args).some(key => !allowedKeys.includes(key))) {
        throw invalid(`Unexpected arguments for ${action}.`);
    }
    if (!arg) return {};

    const value = args[arg.name];
    if (arg.type === 'select' && !arg.options.includes(value)) {
        throw invalid(`${arg.label} is not supported.`);
    }
    if (arg.type === 'scp' && (typeof value !== 'string' || !/^\d{1,4}$/.test(value))) {
        throw invalid('SCP number must contain one to four digits.');
    }
    if (arg.type === 'text' && (typeof value !== 'string' || !value.trim() || value.length > arg.maxLength)) {
        throw invalid(`Broadcast message must contain 1 to ${arg.maxLength} characters.`);
    }
    return { [arg.name]: arg.type === 'text' ? value.trim() : value };
}

function validateLayout(value, { grid = GRID, maxTiles = MAX_TILES } = {}) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1 || !Array.isArray(value.tiles)) {
        throw invalid('Invalid phone dashboard configuration.');
    }
    if (Object.keys(value).some(key => !['version', 'tiles'].includes(key))) {
        throw invalid('Unexpected dashboard properties.');
    }
    if (value.tiles.length > maxTiles) {
        throw invalid(`A phone dashboard can contain at most ${maxTiles} tile${maxTiles === 1 ? '' : 's'}.`);
    }

    const ids = new Set();
    const occupied = new Set();
    const tiles = value.tiles.map(tile => {
        if (!tile || typeof tile !== 'object' || Array.isArray(tile)) throw invalid('Invalid tile.');
        if (Object.keys(tile).some(key => !['id', 'action', 'args', 'x', 'y', 'size'].includes(key))) {
            throw invalid('Unexpected tile properties.');
        }
        const { id, action, x, y, size } = tile;
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) {
            throw invalid('Tile IDs must be unique and contain only letters, numbers, underscores, or hyphens.');
        }
        ids.add(id);
        if (!Object.hasOwn(QUICK_ACTIONS, action)) throw invalid('Unsupported quick action.');
        if (!Number.isInteger(x) || !Number.isInteger(y) || !TILE_SIZES[size]) {
            throw invalid('Tile position or size is invalid.');
        }
        const dimensions = TILE_SIZES[size];
        if (x < 0 || y < 0 || x + dimensions.columns > grid.columns || y + dimensions.rows > grid.rows) {
            throw invalid('Tile does not fit inside the phone dashboard grid.');
        }
        const args = validateArgs(action, tile.args);
        for (let row = y; row < y + dimensions.rows; row++) {
            for (let column = x; column < x + dimensions.columns; column++) {
                const cell = `${column}:${row}`;
                if (occupied.has(cell)) throw invalid('Phone dashboard tiles cannot overlap.');
                occupied.add(cell);
            }
        }
        return { id, action, args, x, y, size };
    }).sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));

    return { version: 1, tiles };
}

function createMobileDashboardService(file = MOBILE_DASHBOARDS_FILE, limits = {}) {
    const config = {
        grid: limits.grid || GRID,
        maxTiles: limits.maxTiles ?? MAX_TILES
    };
    let writeQueue = Promise.resolve();

    async function readAll() {
        try {
            const store = JSON.parse(await fsp.readFile(file, 'utf8'));
            if (!store || typeof store !== 'object' || Array.isArray(store)) {
                throw new Error('Phone dashboard storage must contain a user configuration object.');
            }
            return store;
        } catch (error) {
            if (error.code === 'ENOENT') return {};
            throw error;
        }
    }

    async function getForUser(userId) {
        if (!userId) throw invalid('An authenticated user is required.');
        const store = await readAll();
        return validateLayout(Object.hasOwn(store, userId)
            ? store[userId]
            : { version: 1, tiles: [] }, config);
    }

    async function saveForUser(userId, value) {
        if (!userId) throw invalid('An authenticated user is required.');
        const layout = validateLayout(value, config);
        const scps = await readSCPs();
        if (layout.tiles.some(tile => tile.action === 'breach' && !Object.hasOwn(scps, tile.args.scp))) {
            throw invalid('Choose an SCP from the site registry.');
        }
        const save = writeQueue.then(async () => {
            const store = await readAll();
            store[userId] = layout;
            await fsp.writeFile(file, JSON.stringify(store, null, 2), 'utf8');
            return layout;
        });
        writeQueue = save.catch(() => {});
        return save;
    }

    return { getForUser, saveForUser };
}

const service = createMobileDashboardService();

module.exports = {
    GRID,
    MAX_TILES,
    TILE_SIZES,
    QUICK_ACTIONS,
    validateLayout,
    createMobileDashboardService,
    ...service
};
