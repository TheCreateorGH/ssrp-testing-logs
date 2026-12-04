const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/app');

test('phone dashboard configuration routes require an authenticated session', async () => {
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}/api/mobile-dashboard`;

    try {
        const getResponse = await fetch(baseUrl);
        assert.equal(getResponse.status, 401);
        assert.match((await getResponse.json()).error, /session/i);

        const putResponse = await fetch(baseUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: { version: 1, tiles: [] } })
        });
        assert.equal(putResponse.status, 401);
        assert.match((await putResponse.json()).error, /session/i);
    } finally {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
});
