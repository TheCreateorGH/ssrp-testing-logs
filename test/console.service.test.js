const test = require('node:test');
const assert = require('node:assert/strict');

const permissionService = require('../src/services/permission.service');
const { executeCommand, helpText, safeUser } = require('../src/services/console.service');

test('console permission is part of the action catalog', async () => {
    const actions = await permissionService.getActionCatalog();
    assert.ok(actions.includes('MANAGE:CONSOLE'));
});

test('ADMIN effective permissions include the console permission', async () => {
    const permissions = await permissionService.getRolePermissions('ADMIN');
    assert.equal(permissionService.matches(permissions, 'MANAGE:CONSOLE'), true);
});

test('help lists the supported console commands', async () => {
    const result = await executeCommand('help');
    assert.equal(result.output, helpText());
    assert.match(result.output, /stats/);
    assert.match(result.output, /whoami/);
});

test('client-only commands return explicit client instructions', async () => {
    assert.deepEqual(await executeCommand('clear'), { command: 'clear', output: '' });
    assert.deepEqual(await executeCommand('reload'), { command: 'reload', output: 'Reloading application...' });
});

test('whoami output only contains safe session fields', () => {
    const output = safeUser({
        token: 'secret-token',
        userId: 'user-1',
        username: 'operator',
        name: 'Operator',
        roleCode: 'SD',
        roleName: 'Security Department',
        clearance: 1
    }, ['MANAGE:CONSOLE']);

    assert.deepEqual(output, {
        userId: 'user-1',
        username: 'operator',
        name: 'Operator',
        roleCode: 'SD',
        roleName: 'Security Department',
        clearance: 1,
        permissions: ['MANAGE:CONSOLE']
    });
    assert.equal(output.token, undefined);
});

test('unknown console commands fail with a client error', async () => {
    await assert.rejects(
        executeCommand('not-a-command'),
        error => error.status === 400 && /Unknown command/.test(error.message)
    );
});
