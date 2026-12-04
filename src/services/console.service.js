const fs = require('fs').promises;
const path = require('path');

const { EVENTS_DIR } = require('../config/paths');
const { EventCache } = require('../cache/store');
const { readAllLogs } = require('./log.service');
const { readAllEvents } = require('./event.service');
const { listSessions } = require('./logsession.service');
const { getSnapshot } = require('./control.service');
const packageService = require('./package.service');

const COMMANDS = ['help', 'clear', 'reload', 'dellogs', 'stats', 'status', 'logs', 'sessions', 'whoami', 'export-package', 'preview-package', 'import-package'];
const CLIENT_COMMANDS = new Set(['clear', 'reload']);

function formatJson(value) {
    return JSON.stringify(value, null, 2);
}

function helpText() {
    return [
        'Available commands:',
        '  help                  Show this command list',
        '  clear                 Clear terminal output',
        '  reload                Reload the application',
        '  dellogs               Delete facility event logs',
        '  stats                 Show log, event, and session counts',
        '  status                Show current site status',
        '  logs                  Show the latest test logs',
        '  sessions              Show facility sessions',
        '  whoami                Show the current operator',
        '  export-package <scope> Export logs, events, settings, or full',
        '  preview-package       Preview a Base64 package string',
        '  import-package        Import a Base64 package (replace conflicts)'
    ].join('\n');
}

function safeUser(session, permissions) {
    return {
        userId: session.userId,
        username: session.username,
        name: session.name,
        roleCode: session.roleCode,
        roleName: session.roleName,
        clearance: session.clearance,
        permissions
    };
}

async function executeCommand(command, args = [], context = {}) {
    const name = String(command || '').trim().toLowerCase();
    if (!COMMANDS.includes(name)) {
        const error = new Error(`Unknown command: ${name || '(empty)'}. Type "help" for available commands.`);
        error.status = 400;
        throw error;
    }

    if (CLIENT_COMMANDS.has(name)) {
        return { command: name, output: name === 'clear' ? '' : 'Reloading application...' };
    }

    if (name === 'help') return { command: name, output: helpText() };
    if (name === 'dellogs') {
        const files = await fs.readdir(EVENTS_DIR);
        const eventFiles = files.filter(file => file.endsWith('.md'));
        await Promise.all(eventFiles.map(file => fs.unlink(path.join(EVENTS_DIR, file))));
        EventCache.clear();
        return { command: name, output: `Deleted ${eventFiles.length} facility event log(s).` };
    }

    if (name === 'stats') {
        const [logs, events, sessions] = await Promise.all([readAllLogs(), readAllEvents(), listSessions()]);
        return {
            command: name,
            output: formatJson({
                testLogs: logs.length,
                facilityEvents: events.length,
                sessions: sessions.length,
                activeSession: sessions.find(session => session.active)?.label || null
            })
        };
    }

    if (name === 'status') {
        return { command: name, output: formatJson(await getSnapshot()) };
    }

    if (name === 'logs') {
        const logs = await readAllLogs();
        return {
            command: name,
            output: formatJson(logs.slice(0, 10).map(log => ({
                id: log.id,
                scp: log.scp,
                finalStatus: log.finalStatus,
                createdAt: log.createdAt,
                updatedAt: log.updatedAt
            })))
        };
    }

    if (name === 'sessions') {
        return { command: name, output: formatJson(await listSessions()) };
    }

    if (name === 'export-package') {
        const scope = String(args[0] || 'logs').toLowerCase();
        if (['logs', 'events'].includes(scope) && scope === 'logs' && !(context.permissions || []).includes('EXPORT:TEST')) {
            throw Object.assign(new Error('Missing permission: EXPORT:TEST'), { status: 403 });
        }
        if (scope === 'events' && !(context.permissions || []).includes('VIEW:EVENT')) {
            throw Object.assign(new Error('Missing permission: VIEW:EVENT'), { status: 403 });
        }
        if (['settings', 'full'].includes(scope) && context.session.roleCode !== 'ADMIN') {
            throw Object.assign(new Error('Administrator permission required.'), { status: 403 });
        }
        const result = await packageService.exportPackage(scope);
        return { command: name, output: result.package };
    }

    if (name === 'preview-package') {
        const encoded = args.join(' ').trim();
        return { command: name, output: formatJson(await packageService.previewPackage(encoded, context)) };
    }

    if (name === 'import-package') {
        const encoded = args.join(' ').trim();
        const decoded = packageService.decodePackage(encoded);
        if (['logs', 'events'].includes(decoded.payload.kind) && !(context.permissions || []).includes('IMPORT:TEST')) {
            throw Object.assign(new Error('Missing permission: IMPORT:TEST'), { status: 403 });
        }
        if (['settings', 'full'].includes(decoded.payload.kind) && context.session.roleCode !== 'ADMIN') {
            throw Object.assign(new Error('Administrator permission required.'), { status: 403 });
        }
        if (decoded.payload.kind === 'full') {
            throw Object.assign(new Error('Full snapshot imports require confirmation through the web UI.'), { status: 400 });
        }
        const result = await packageService.importPackage(encoded, {
            session: context.session,
            headers: {}
        }, 'replace');
        return { command: name, output: formatJson(result) };
    }

    return {
        command: name,
        output: formatJson(safeUser(context.session, context.permissions || []))
    };
}

module.exports = { COMMANDS, executeCommand, helpText, safeUser };
