// Activated before anything else so every subsequent require/log call
// (including the bootstrap-admin banner) is already covered.
require('./src/debug/logger').activate();

const http = require('http');
const app = require('./src/app');
const { readAllLogs } = require('./src/services/log.service');
const scheduler = require('./src/realtime/scheduler');
const userService = require('./src/services/user.service');
const logSessionService = require('./src/services/logsession.service');
const { IP, PORT } = require('./src/config/network');
const websocket = require('./src/realtime/websocket');

(async () => {
    await userService.ensureBootstrapAdmin();
    await logSessionService.ensureDefaultSession();

    // An explicit http.Server (rather than the one app.listen() creates
    // implicitly) so the WebSocket server can attach to the same port
    // via the upgrade event.
    const server = http.createServer(app);
    websocket.attach(server);

    server.listen(PORT, IP, async () => {
        const logs = await readAllLogs();
        scheduler.start();
        console.silent(`
╔════════════════════════════════════════════════════╗
║  ☣  SSRP TEST LOG SYSTEM  v2.0  — ONLINE           ║
║  http://${IP}:${PORT}                             ║
║  WebSocket:  ws://${IP}:${PORT}/ws                 ║
║  Loaded ${String(logs.length).padEnd(3)} existing log(s) from /logs/        ║
╚════════════════════════════════════════════════════╝
`);
    });
})();
