const test = require('node:test'); const assert = require('node:assert');
test('uses the test database', () => { assert.strictEqual(process.env.DATABASE_URL, 'postgres://localhost:5432/app_test'); });
test('runs under npm test', () => { assert.ok(true); });
