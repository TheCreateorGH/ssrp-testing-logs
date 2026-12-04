const crypto = require('crypto');
const fs = require('fs');
const { SESSIONS_FILE } = require('../config/paths');
const streamdeckTokenService = require('./streamdeck-token.service');

/** token -> { token, userId, username, name, roleCode, roleName, clearance, createdAt } */
const sessions = new Map();
let sessionsLoaded = false;

function readPersistedSessions() {
    try {
        const stored = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
        return Array.isArray(stored) ? stored : [];
    } catch {
        return [];
    }
}

function loadPersistedSessions() {
    if (sessionsLoaded) return;
    sessionsLoaded = true;
    for (const session of readPersistedSessions()) {
        if (session?.token) sessions.set(session.token, session);
    }
}

function persistSessions() {
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify([...sessions.values()], null, 2), { encoding: 'utf8', mode: 0o600 });
}

function createSession(user, roleName) {
    loadPersistedSessions();
    const token = crypto.randomBytes(24).toString('hex');
    const session = {
        token,
        userId: user.id,
        username: user.username,
        name: user.displayName || user.username,
        roleCode: user.roleCode,
        roleName,
        clearance: user.clearance,
        mustChangePassword: !!user.mustChangePassword,
        createdAt: new Date().toISOString()
    };
    sessions.set(token, session);
    persistSessions();
    return session;
}

function getSession(token) {
    if (!token) return null;
    loadPersistedSessions();
    return sessions.get(token) || streamdeckTokenService.getSession(token);
}

function destroySession(token) {
    loadPersistedSessions();
    const deleted = sessions.delete(token);
    persistSessions();
    return deleted;
}

/** Invalidates every active session belonging to a user — used when an
 *  admin deletes the account, resets the password, or changes the role,
 *  so a stale session can't keep acting under old privileges. */
function destroyAllSessionsForUser(userId) {
    loadPersistedSessions();
    for (const [token, session] of sessions) {
        if (session.userId === userId) sessions.delete(token);
    }
    persistSessions();
}

module.exports = { createSession, getSession, destroySession, destroyAllSessionsForUser };
