const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const source = fs.readFileSync(path.join(__dirname, '../utils/dailyVisitLimit.js'), 'utf8');
  const { assertVisitCapacity, ensureDailyVisitCapacity } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  assert.doesNotThrow(() => assertVisitCapacity(4, 6));
  assert.throws(() => assertVisitCapacity(4, 7), /최대 6개/);
  assert.throws(() => assertVisitCapacity(10, 1), /최대 0개/);
  assert.doesNotThrow(() => assertVisitCapacity(10, 0));
  assert.throws(() => assertVisitCapacity(-1, 1));
  const requests = [];
  const transport = async url => { requests.push(url); return { ok: true, json: async () => ({ limit: 10, count: 4, remaining: 6 }) }; };
  await ensureDailyVisitCapacity('https://backend.test/', 6, transport);
  await assert.rejects(() => ensureDailyVisitCapacity('https://backend.test', 7, transport), /최대 6개/);
  assert.deepEqual(requests, ['https://backend.test/api/locations/daily-capacity', 'https://backend.test/api/locations/daily-capacity']);
  await assert.rejects(() => ensureDailyVisitCapacity('https://backend.test', 1, async () => ({ ok: false, json: async () => ({}) })));
  console.log('Daily visit limit checks passed: combined capacity, boundaries, authoritative count and unavailable server');
})().catch(error => { console.error(error); process.exitCode = 1; });
