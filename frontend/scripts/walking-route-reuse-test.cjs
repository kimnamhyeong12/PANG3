const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('../node_modules/@babel/core');
const modules = new Map();
function load(name) {
  const file = path.resolve(__dirname, '../utils', name.endsWith('.js') ? name : `${name}.js`);
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const code = babel.transformSync(fs.readFileSync(file, 'utf8'), { configFile: false, babelrc: false,
    plugins: [require('../node_modules/@babel/plugin-transform-modules-commonjs')] }).code;
  new Function('module', 'exports', 'require', code)(module, module.exports, name => load(name));
  return module.exports;
}
const { createWalkingRouteCache, reuseWalkingRoute, rememberWalkingRoute } = load('walkingRouteReuse');
const origin = { lat: 35, lng: 129 };
const a = { id: 1, lat: 35.001, lng: 129.001, status: 'pending' };
const b = { id: 2, lat: 35.002, lng: 129.002, status: 'pending' };
const rows = [a, b], scope = 'user1:group1', day = '2026-12-03';
const leg = (from, to, returning = false) => ({ from, to, destinationKey: String(to.id), isReturnLocation: returning,
  path: [{ latitude: from.lat, longitude: from.lng }, { latitude: to.lat, longitude: to.lng }],
  totalDistance: 150, totalDuration: 200, mode: 'walk' });
const cache = createWalkingRouteCache({ legs: [leg(origin, a), leg(a, b)] }, scope, rows, day);
const reuse = (cache, start = origin, target = a, members = rows, space = scope, date = day) =>
  reuseWalkingRoute(cache, space, members, date, start, target);
assert.equal(reuse(cache).totalDuration, 200);
assert.equal(reuse(cache, { lat: 35.0001, lng: 129 }).totalDuration, 200);
assert.equal(reuse(cache, { lat: 35.001, lng: 129 }), null, 'moving away requires a fresh route');
assert.equal(reuse(cache, origin, b), null, 'a later stop cannot use a route starting at another visit');
assert(reuse(cache, a, b, [{ ...a, status: 'complete' }, b]), 'completion preserves the next selected leg');
assert.equal(reuse(cache, origin, { ...a, status: 'complete' }), null);
assert.equal(reuse(cache, origin, a, [...rows, { id: 3, lat: 35.003, lng: 129.003 }]), null);
assert.equal(reuse(cache, origin, a, [a]), null);
assert.equal(reuse(cache, origin, { ...a, lat: 35.0011 }, [{ ...a, lat: 35.0011 }, b]), null);
assert.equal(reuse(cache, origin, a, rows, 'user2:group1'), null);
assert.equal(reuse(cache, origin, a, rows, scope, '2026-12-04'), null);
const target = { id: 'return', lat: 35.004, lng: 129.004, isReturnLocation: true };
const returning = createWalkingRouteCache({ legs: [leg(b, target, true)] }, scope, rows, day);
assert(reuse(returning, b, target));
assert.equal(reuse(returning, b, { ...target, lat: 35.005 }), null);
const invalid = createWalkingRouteCache({ legs: [{ ...leg(origin, a), path: [] }] }, scope, rows, day);
assert.equal(reuse(invalid), null);
const remembered = rememberWalkingRoute(null, scope, rows, day, origin, a,
  { segment: { path: leg(origin, a).path, totalDistance: 150, totalDuration: 200 } });
assert(reuse(remembered), 'preview geometry can be reused for guidance start');
console.log('Walking reuse passed: selected legs, completion, origin, visit changes, scope, day, return and fresh preview');
