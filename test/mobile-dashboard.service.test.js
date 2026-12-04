const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const { readSCPs } = require('../src/services/scp.service');
const {
    createMobileDashboardService,
    validateLayout
} = require('../src/services/mobile-dashboard.service');

const TEST_STORE = path.join(__dirname, '.mobile-dashboard-store.test.json');

test('phone dashboard layouts are validated and persisted per user', async () => {
    const service = createMobileDashboardService(TEST_STORE);
    const aliceLayout = {
        version: 1,
        tiles: [
            { id: 'alarm-1', action: 'alarm', args: { value: 'Site Lockdown' }, x: 0, y: 0, size: 'wide' },
            { id: 'broadcast-1', action: 'broadcast', args: { message: 'Remain in assigned sectors.' }, x: 2, y: 0, size: 'small' }
        ]
    };

    try {
        await fs.rm(TEST_STORE, { force: true });
        const catalog = await readSCPs();
        let missingScp = '9999';
        while (Object.hasOwn(catalog, missingScp)) missingScp = String(Number(missingScp) - 1);
        await assert.rejects(service.saveForUser('alice', {
            version: 1,
            tiles: [{ id: 'breach-1', action: 'breach', args: { scp: missingScp }, x: 0, y: 0, size: 'small' }]
        }), { status: 400 });

        const saved = await service.saveForUser('alice', aliceLayout);
        assert.deepEqual(saved, aliceLayout);
        assert.deepEqual(await service.getForUser('alice'), aliceLayout);
        assert.deepEqual(await service.getForUser('bob'), { version: 1, tiles: [] });

        await service.saveForUser('bob', {
            version: 1,
            tiles: [{ id: 'cdc-1', action: 'cdc', args: { value: 'Off' }, x: 0, y: 0, size: 'small' }]
        });
        assert.equal((await service.getForUser('alice')).tiles[0].action, 'alarm');
        assert.equal((await service.getForUser('bob')).tiles[0].action, 'cdc');
    } finally {
        await fs.rm(TEST_STORE, { force: true });
    }
});

test('phone dashboard rejects unsupported actions, invalid arguments, overflow, and overlap', () => {
    const validTile = { id: 'tile-1', action: 'threat', args: { value: 'High' }, x: 0, y: 0, size: 'small' };
    const config = tiles => ({ version: 1, tiles });

    assert.deepEqual(validateLayout(config([
        { id: 'riot-end', action: 'cdcRiotEnd', args: {}, x: 0, y: 0, size: 'small' }
    ])).tiles, [
        { id: 'riot-end', action: 'cdcRiotEnd', args: {}, x: 0, y: 0, size: 'small' }
    ]);
    assert.throws(() => validateLayout(config([{ ...validTile, action: 'custom' }])), { status: 400 });
    assert.throws(() => validateLayout(config([{ ...validTile, args: { value: 'Critical' } }])), { status: 400 });
    assert.throws(() => validateLayout(config([{ ...validTile, x: 4, size: 'wide' }])), { status: 400 });
    assert.throws(() => validateLayout(config([
        validTile,
        { ...validTile, id: 'tile-2', x: 0, y: 0 }
    ])), { status: 400 });
    assert.throws(() => validateLayout(config([
        { ...validTile, args: { value: 'High', extra: true } }
    ])), { status: 400 });
});

test('phone dashboard limits can be configured globally', () => {
    const limits = { grid: { columns: 2, rows: 2 }, maxTiles: 1 };
    const validTile = { id: 'tile-1', action: 'threat', args: { value: 'High' }, x: 1, y: 1, size: 'small' };

    assert.deepEqual(validateLayout({ version: 1, tiles: [validTile] }, limits), {
        version: 1,
        tiles: [validTile]
    });
    assert.throws(() => validateLayout({
        version: 1,
        tiles: [validTile, { ...validTile, id: 'tile-2', x: 0, y: 0 }]
    }, limits), { status: 400, message: 'A phone dashboard can contain at most 1 tile.' });
    assert.throws(() => validateLayout({
        version: 1,
        tiles: [{ ...validTile, x: 2 }]
    }, limits), { status: 400 });
});

test('phone dashboard reports corrupted persisted configuration instead of showing an empty dashboard', async () => {
    const service = createMobileDashboardService(TEST_STORE);

    try {
        await fs.writeFile(TEST_STORE, JSON.stringify({
            alice: { version: 99, tiles: [] }
        }), 'utf8');
        await assert.rejects(service.getForUser('alice'), { status: 400 });

        await fs.writeFile(TEST_STORE, '[]', 'utf8');
        await assert.rejects(service.getForUser('alice'), /must contain a user configuration object/);

        await fs.writeFile(TEST_STORE, '{invalid json', 'utf8');
        await assert.rejects(service.getForUser('alice'), SyntaxError);
    } finally {
        await fs.rm(TEST_STORE, { force: true });
    }
});
