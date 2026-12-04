const test = require('node:test');
const assert = require('node:assert/strict');

const {
    encodePackage,
    decodePackage
} = require('../src/services/package.service');

test('encodes and decodes a versioned package round trip', () => {
    const payload = {
        kind: 'logs',
        logs: [{ id: 'log-1', scp: '173', finalStatus: 'Success' }]
    };
    const encoded = encodePackage(payload);

    assert.match(encoded, /^[A-Za-z0-9+/]+=*$/);
    const decoded = decodePackage(encoded);
    assert.equal(decoded.version, 1);
    assert.deepEqual(decoded.payload, payload);
});

test('rejects malformed and checksum-mismatched packages', () => {
    assert.throws(() => decodePackage('not base64!'), /Base64/);

    const encoded = encodePackage({ kind: 'settings', settings: { site_title: 'A' } });
    const zlib = require('zlib');
    const envelope = JSON.parse(zlib.gunzipSync(Buffer.from(encoded, 'base64')).toString('utf8'));
    envelope.payload.settings.site_title = 'B';
    const tampered = zlib.gzipSync(Buffer.from(JSON.stringify(envelope), 'utf8')).toString('base64');

    assert.throws(() => decodePackage(tampered), /checksum mismatch/i);
});
