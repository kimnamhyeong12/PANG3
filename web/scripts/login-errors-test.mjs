import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/api/client.js', import.meta.url), 'utf8');
const declaration = source.match(/export function isServerDown\(error\) \{[\s\S]*?\n\}/)[0].replace('export ', '');
const isServerDown = vm.runInNewContext(`(${declaration})`);
// SessionClient returns ordinary Error objects carrying the HTTP status.
for (const status of [400, 401, 403, 429]) {
  const error = Object.assign(new Error('Login rejected'), { status });
  assert.equal(isServerDown(error), false, `HTTP ${status} is an API response`);
}
for (const status of [0, 502, 503, 504]) {
  assert.equal(isServerDown(Object.assign(new Error('Unavailable'), { status })), true);
}
assert.equal(isServerDown(new TypeError('Failed to fetch')), true);
assert.equal(isServerDown(new DOMException('Timed out', 'AbortError')), true);
console.log('PASS login rejection is distinguished from network and gateway failures');
