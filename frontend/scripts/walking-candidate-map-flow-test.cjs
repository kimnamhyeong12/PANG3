const assert = require('node:assert/strict');
const { createScreen } = require('./map-recommendation-harness.cjs');
const point = (lat, lng) => ({ latitude: lat, longitude: lng });
(async () => {
  const app = createScreen({ nativeNavigation: true });
  app.props.locations = [1, 2, 3].map(id => ({ id, lat: 35, lng: 129 + id / 1000,
    status: 'pending', markerNumber: id, visitOrderVersion: 2, detailAddress: `방문지 ${id}` }));
  app.render();
  app.find('MapCanvas').props.onCurrentLocationChange({ lat: 35, lng: 129 }); app.render(); await app.settle();
  app.find('TouchableOpacity', '도보 이동').props.onPress(); app.render(); await app.settle();
  const pending = app.find('TouchableOpacity', '경로최적화').props.onPress(); app.render(); await app.settle();
  const input = app.pendingOrders.shift(); assert(input); assert.equal(input.input.transportMode, 'walk');
  const ordered = [...app.props.locations];
  const origin = { lat: 35, lng: 129 };
  const legs = ordered.map((to, i) => {
    const from = i ? ordered[i - 1] : origin;
    return { from, to, destinationKey: String(to.id), isReturnLocation: false,
      path: [point(from.lat, from.lng), point(to.lat, to.lng)], totalDistance: 100, totalDuration: 70 };
  });
  input.resolve({ ok: true, json: async () => ({ optimizedLocations: ordered, basis: 'roadDuration',
    candidateCount: 5, walkingPlan: { origin, legs } }) });
  await pending; await app.settle();
  app.find('MapCanvas').props.onMarkerClick(app.props.locations[0]); app.render(); await app.settle();
  assert.equal(app.requests.length, 0, 'optimized walking preview reuses the chosen route');
  await app.find('TouchableOpacity', '안내 시작').props.onPress(); await app.settle();
  assert.equal(app.props.isGuiding, true);
  assert.equal(app.props.routeSegments[0].totalDuration, 70);
  assert.equal(app.requests.length, 0, 'walking guidance start makes no extra route request');
  const map = app.nodes().find(node => typeof node.props?.onRerouteRequest === 'function');
  assert(map, 'walking map exposes the reroute callback');
  const reroute = map.props.onRerouteRequest({ lat: 35, lng: 129 });
  app.render(); await app.settle();
  assert.equal(app.requests.length, 1, 'explicit rerouting bypasses even a matching cached route');
  app.response(app.requests.shift(), { segments: [{ path: legs[0].path }], totalDistance: 120, totalDuration: 85 });
  await reroute; await app.settle();
  assert.equal(app.props.routeSegments[0].totalDuration, 85);
  console.log('Walking map flow passed: optimized geometry -> preview -> start without API, forced reroute uses API');
})().catch(error => { console.error(error); process.exitCode = 1; });
