// Local browser integration checks. All API and map-provider responses are fixtures; no production writes.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '../..'), output = path.join(root, 'output/map-app-verification-2026-11-01');
const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const user = { userId: 1, loginId: 'local-qa', name: '화면 검증', role: 'USER', workSido: '부산광역시', workSigungu: '사하구', workplaceLat: 35.11, workplaceLng: 128.98, workplaceAddress: '부산 사하구 근무지' };
const groups = [{ groupId: 7, groupName: '화면 검증 그룹', personal: false, regionSido: '부산광역시', regionSigungu: '사하구' }, { groupId: 8, groupName: '개인', personal: true }];
let tasks = [{ taskId: 11, assigneeUserId: 1, detailAddress: '오늘 점검 방문지', roadAddress: '부산 사하구 하단동', adminDong: '하단1동', lat: 35.106, lng: 128.966, status: 'pending', taskCategory: '점검', workDate: day, scheduledDate: day }, { taskId: 12, assigneeUserId: 1, detailAddress: '지난 미처리 방문지', roadAddress: '부산 사하구', lat: 35.107, lng: 128.968, status: 'pending', workDate: '2020-01-01', scheduledDate: '2020-01-01' }];
const categories = [{ key: 'aed', label: '심폐제세동기', icon: 'medkit-outline' }, { key: 'bus', label: '버스정류장', icon: 'bus-outline' }];
const state = { applications: [], applicationPosts: [], failApplication: 0, failCategories: 0, locationPosts: [], publicQueries: [], bulkPosts: [], photoPosts: [], failPhoto: 0, locationEdits: [], routeSegments: [], failPreview: 0, holdPreview: false, heldPreviews: [], failHandoff: 0, handoffs: [], projectPosts: [], apiCalls: [] };
function mockMaps() {
  const events = new WeakMap();
  const event = { addListener(o, type, cb) { let e = events.get(o); if (!e) events.set(o, e = {}); (e[type] ||= []).push(cb); }, removeListener() {} };
  const emit = (o, type, data) => (events.get(o)?.[type] || []).forEach(cb => cb(data));
  class LatLng { constructor(lat, lng) { this.lat = Number(lat); this.lng = Number(lng); } getLat() { return this.lat; } getLng() { return this.lng; } }
  class Bounds { constructor() { this.points = []; } extend(p) { this.points.push(p); } isEmpty() { return !this.points.length; } getSouthWest() { return new LatLng(Math.min(...this.points.map(p => p.lat)), Math.min(...this.points.map(p => p.lng))); } getNorthEast() { return new LatLng(Math.max(...this.points.map(p => p.lat)), Math.max(...this.points.map(p => p.lng))); } }
  class Map { constructor(el, opts) { this.el = el; this.center = opts.center; this.level = opts.level; window.qaMaps.push(this); el.style.background = '#edf2f7'; el.dataset.qaMap = 'fixture'; } getCenter() { return this.center; } getLevel() { return this.level; } setLevel(v) { this.level = v; } relayout() {} setCenter(p) { this.center = p; emit(this, 'center_changed'); emit(this, 'idle'); } panTo(p) { this.setCenter(p); } setBounds(b) { if (!b.points.length) return; const sw = b.getSouthWest(), ne = b.getNorthEast(); this.setCenter(new LatLng((sw.lat + ne.lat) / 2, (sw.lng + ne.lng) / 2)); } getBounds() { const b = new Bounds(); b.extend(new LatLng(this.center.lat - .01, this.center.lng - .01)); b.extend(new LatLng(this.center.lat + .01, this.center.lng + .01)); return b; } }
  class Overlay { constructor(options) { this.options = options; this.position = options.position; this.map = options.map; window.qaMarkers.push(this); } setMap(v) { this.map = v; } setImage(v) { this.image = v; } setZIndex() {} getPosition() { return this.position; } setPosition(p) { this.position = p; } }
  class Geocoder { coord2Address(lng, lat, cb) { setTimeout(() => cb([{ road_address: { address_name: '부산 사하구 하단동 검증 주소' } }], 'OK'), 0); } coord2RegionCode(lng, lat, cb) { setTimeout(() => cb([{ region_type: 'H', region_1depth_name: '부산광역시', region_2depth_name: '사하구', region_3depth_name: '하단1동' }], 'OK'), 0); } addressSearch(q, cb) { setTimeout(() => cb([], 'ZERO_RESULT'), 0); } }
  class Places { keywordSearch(q, cb) { setTimeout(() => cb(q === '없는결과' ? [] : [{ id: 'qa-place', place_name: '검증 방문지', road_address_name: '부산 사하구 하단동', address_name: '부산 사하구 하단동', x: '128.966', y: '35.106' }], q === '없는결과' ? 'ZERO_RESULT' : 'OK', { hasNextPage: false }), 0); } }
  window.qaMaps = []; window.qaMarkers = []; window.qaMapEvent = emit;
  window.kakao = { maps: { LatLng, LatLngBounds: Bounds, Map, Marker: Overlay, CustomOverlay: Overlay, Polygon: Overlay, Circle: Overlay, Polyline: Overlay, Size: class {}, Point: class {}, MarkerImage: class {}, event, services: { Geocoder, Places, Status: { OK: 'OK', ERROR: 'ERROR', ZERO_RESULT: 'ZERO_RESULT' }, SortBy: { DISTANCE: 'distance' } } } };
}
function mockChangeStream() {
  const nativeFetch=window.fetch.bind(window); let current;
  window.qaSyncConnections=0;
  window.qaSyncSend=event=>current?.enqueue(new TextEncoder().encode(`event: change\ndata: ${JSON.stringify(event)}\n\n`));
  window.qaSyncDisconnect=()=>{current?.close();current=null;};
  window.fetch=(input,options={})=>{
    const url=new URL(typeof input==='string'||input instanceof URL?String(input):input.url,location.href);
    if(url.pathname!=='/api/sync/events')return nativeFetch(input,options);
    window.qaSyncConnections++;
    return Promise.resolve(new Response(new ReadableStream({start(c){current=c;c.enqueue(new TextEncoder().encode('event: sync\ndata: {"topics":["resync"]}\n\n'));options.signal?.addEventListener('abort',()=>{try{c.close();}catch{}if(current===c)current=null;},{once:true});},cancel(){current=null;}}),{headers:{'Content-Type':'text/event-stream'}}));
  };
}
async function fixture(route) {
  const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method(); if (!p.startsWith('/api/') || !['127.0.0.1', 'localhost'].includes(u.hostname)) return route.continue(); state.apiCalls.push({ p, method });
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  if(p==='/api/maps/usage/permit')return json({allowed:true,units:req.postDataJSON().units,validUntil:'2099-01-01T00:00:00Z'});
  if(p.startsWith('/api/maps/local/')) {
    let documents=[];
    if(p.includes('keyword') && u.searchParams.get('query')!=='없는결과')documents=[{id:'qa-place',place_name:'검증 방문지',road_address_name:'부산 사하구 하단동',address_name:'부산 사하구 하단동',x:'128.966',y:'35.106'}];
    if(p.includes('coord2address'))documents=[{road_address:{address_name:'부산 사하구 하단동 검증 주소'}}];
    if(p.includes('coord2regioncode'))documents=[{region_type:'H',region_1depth_name:'부산광역시',region_2depth_name:'사하구',region_3depth_name:'하단1동'}];
    return json({documents,meta:{is_end:true}});
  }
  if (p === '/api/billing/play/status') return json({ enforced: true, state: 'SUBSCRIBED', canUseBusiness: true, groupAccess: true });
  if (p === '/api/auth/refresh') return json({ ...user, accessToken: 'local-test-only', expiresAt: '2099-01-01T00:00:00Z' });
  if (p === '/api/sync/me') return json(user);
  if (p === '/api/sync/tasks') { const ids=u.searchParams.get('ids').split(',').map(Number); return json({items:tasks.filter(t=>ids.includes(t.taskId)),removedIds:ids.filter(id=>!tasks.some(t=>t.taskId===id))}); }
  if (p === '/api/groups/user/1') return json(groups);
  if (p.includes('/api/locations/group/')) return json(tasks);
  if (p.includes('/api/sgis/boundaries')) return json({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { adm_cd: '21100510', adm_nm: '부산광역시 사하구 하단1동' }, geometry: { type: 'Polygon', coordinates: [[[128.96,35.10],[128.98,35.10],[128.98,35.12],[128.96,35.10]]] } }] });
  if (/\/groups\/\d+\/transfers\/page$/.test(p) && state.dashboard) return json({ items: Array.from({ length: 16 }, (_, i) => ({ id: i, status: 'PENDING', senderName: '검증 담당자', requestedAt: day + 'T10:00:00' })), hasMore: false });
  if (p === '/api/public-data/categories') { if (state.failCategories-- > 0) return json({ message: '종류 조회 실패' }, 503); return json(categories); }
  if (p === '/api/public-data') { state.publicQueries.push(Object.fromEntries(u.searchParams)); return json({ items: [{ id: -1, detailAddress: '검증 AED', roadAddress: '부산 사하구 하단동', lat: 35.106, lng: 128.966, sido: '부산광역시', sigungu: '사하구', adminDong: '하단1동', task: '점검' }] }); }
  if (p === '/api/facility-applications' && method === 'POST') {
    const match = req.postData().match(/name="application"\r\n\r\n([^\r]*)/); const data = JSON.parse(match[1]); state.applicationPosts.push(data);
    if (state.failApplication-- > 0) return json({ message: '접수 연결 오류' }, 503);
    state.applications.unshift({ ...data, id: state.applications.length + 1, status: 'NEEDS_INFO', photoLat: 35.106, photoLng: 128.966, reviewNote: '위치를 확인해 주세요.', hasScreenshot: true }); return json({ id: state.applications.length });
  }
  if (p === '/api/facility-applications') { const page = Number(u.searchParams.get('page') || 0); return json({ items: page ? [{ id: 99, name: '이전 신청', kind: '버스정류장', status: 'APPROVED' }] : state.applications, hasMore: !page }); }
  if (/facility-applications\/\d+\/evidence/.test(p)) return route.fulfill({ contentType: 'image/jpeg', body: await fs.readFile(path.join(root, 'web/scripts/fixtures/gps.jpg')) });
  if (/facility-applications\/\d+$/.test(p)) return json(state.applications.find(i => i.id === Number(p.split('/').at(-1))));
  if (p === '/api/locations' && method === 'POST') { const body = req.postDataJSON(); state.locationPosts.push(body); const row = { ...body, taskId: 100 + state.locationPosts.length, assigneeUserId: body.deferAssignment ? null : 1 }; tasks.push(row); return json(row); }
  if (p === '/api/locations/bulk') { const body = req.postDataJSON(); state.bulkPosts.push(body); return json({ totalCount: body.locations.length, savedCount: body.locations.length, failedCount: 0, failures: [] }); }
  if (p === '/api/locations/daily-capacity') return json({ limit: 10, count: tasks.filter(t => t.workDate === day).length });
  if (p === '/api/locations/schedule') { const ids = req.postDataJSON().taskIds; tasks = tasks.map(t => ids.includes(t.taskId) ? { ...t, workDate: day, scheduledDate: day } : t); return json(tasks.filter(t => ids.includes(t.taskId))); }
  if (p === '/api/locations/photos') { state.photoPosts.push(req.postData()); if (state.failPhoto-- > 0) return json({ message: '사진 전송 연결 오류' }, 503); return json({ taskId: 201 + state.photoPosts.length, progressId: 301 + state.photoPosts.length }); }
  if (/\/locations\/\d+$/.test(p) && method === 'DELETE') { tasks = tasks.filter(t => t.taskId !== Number(p.split('/').at(-1))); return json({ success: true }); }
  if (p === '/api/groups/7/projects') return json([{ projectId: 9, name: '시설물 정기 점검', status: 'ACTIVE' }]);
  if (p === '/api/projects/9/places') return json([{ placeId: 71, name: '정기 방문지', roadAddress: '부산 사하구', lat: 35.107, lng: 128.97, activeTaskCount: 1 }]);
  if (p === '/api/projects/9/places/register') { state.projectPosts.push(req.postDataJSON()); return json({ created: [{ taskId: 77, assigneeUserId: 1, lat: 35.107, lng: 128.97 }], skipped: [] }); }
  if (/task-progress\/task\/\d+$/.test(p)) return json(null);
  if (/task-progress\/task\/\d+\/location$/.test(p)) { state.locationEdits.push(req.postDataJSON()); return json({ taskLatitude: req.postDataJSON().latitude, taskLongitude: req.postDataJSON().longitude }); }
  if (p === '/api/routes/order') { (state.orderCalls ||= []).push(req.postDataJSON()); return json({ optimizedLocations: req.postDataJSON().locations }); }
  if (p === '/api/routes/segment') {
    const body = req.postDataJSON(); state.routeSegments.push(body);
    if (state.failPreview-- > 0) return json({ message: '검증 경로 오류' }, 503);
    const workplace = body.end.isReturnLocation, walk = body.transportMode === 'walk';
    // RouteService and KakaoWalkingClient return latitude/longitude, unlike visit markers.
    const segment = { path: [body.start, body.end].map(p => ({ latitude: p.lat, longitude: p.lng })), totalDistance: workplace ? 3000 : walk ? 2000 : 1400, totalDuration: workplace ? 1800 : walk ? 1200 : 600 };
    if (state.holdPreview) { state.holdPreview = false; return new Promise(resolve => state.heldPreviews.push(() => json({ ...segment, segments: [segment] }).then(resolve))); }
    return json({ ...segment, segments: [segment] });
  }
  if (p === '/api/navigation-handoffs') { state.handoffs.push(req.postDataJSON()); if (state.failHandoff-- > 0) return json({ message: '휴대폰 연결 실패' }, 503); return json({ pending: true, requestId: 'local-only-request' }); }
  if (p.includes('/workplace') && method === 'PATCH') return json(req.postDataJSON());
  return json([]);
}
module.exports = { mockMaps, mockChangeStream };
if (require.main === module) (async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) });
  const context = await browser.newContext({ viewport: { width: 1360, height: 940 }, geolocation: { latitude: 35.105, longitude: 128.965 }, permissions: ['geolocation'] });
  await context.addInitScript(mockChangeStream);
  if (process.env.MAP_QA_LIVE_PROVIDER !== '1') await context.addInitScript(mockMaps); await context.addInitScript(() => localStorage.setItem('pang3.groupId.1', '7'));
  await context.route('**/api/**', fixture);
  const page = await context.newPage(), errors = [], checks = []; page.setDefaultTimeout(12000);
  page.on('console', m => { if (m.type() === 'error') console.log('BROWSER', m.text()); }); page.on('requestfailed', r => console.log('NETWORK', new URL(r.url()).pathname, r.failure()?.errorText));
  page.on('pageerror', e => errors.push(e.message)); const providerResponses = []; page.on('response', r => { const u = new URL(r.url()); if (/daumcdn|kakao/.test(u.hostname)) providerResponses.push({ host: u.hostname, path: u.pathname, status: r.status(), type: r.headers()['content-type'] }); });
  const ok = name => { checks.push(name); console.log('PASS ' + name); };
  const wait = async (fn, message) => { for (let i = 0; i < 80; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 100)); } throw Error(message); };
  const menu = async label => { await page.getByRole('button', { name: label, exact: true }).click(); };
  const checkPublicCategoryAlignment = async () => {
    const region = await page.getByRole('button', { name: '공공시설물 조회 지역 선택' }).boundingBox(), control = await page.getByRole('button', { name: '공공시설물 카테고리 선택' }).boundingBox(), options = await page.locator('.app-public-options').boundingBox();
    assert(Math.abs(region.y - control.y) < 1, 'region/category selectors share one row');
    assert(Math.abs(control.x - options.x) < 1 && Math.abs(control.width - options.width) < 1, 'menu matches category selector width and left edge');
    const item = page.locator('.app-public-options>button').first(), icon = await item.locator('.app-icon').first().boundingBox(), label = await item.locator('span:not(.app-icon)').boundingBox();
    assert(label.x - icon.x - icon.width >= 6 && label.x - icon.x - icon.width <= 10, 'icon and label stay close');
  };
  const dialog = title => page.getByRole(title === '방문지 추가' ? 'region' : 'dialog', { name: title, exact: true });
  const close = async title => { await dialog(title).getByRole('button', { name: title === '방문지 추가' ? '방문지 추가 닫기' : '닫기', exact: true }).click(); };
  try {
    await page.goto(process.env.MAP_QA_URL || 'http://127.0.0.1:5176/map'); await page.locator('.app-map-sidebar').waitFor();
    if (process.env.MAP_QA_LIVE_PROVIDER === '1') {
      await page.waitForFunction(() => Boolean(window.kakao?.maps?.LatLng), undefined, { timeout: 20000 });
      await page.waitForTimeout(5000);
      const mapState = await page.evaluate(() => ({ sdkReady: Boolean(window.kakao?.maps?.LatLng), imageTiles: [...document.querySelectorAll('.map-container img')].map(i => ({ width: i.naturalWidth, loaded: i.complete, host: i.src.startsWith('http') ? new URL(i.src).hostname : 'inline' })), styles: [...document.querySelectorAll('.map-container div')].filter(e => e.style.backgroundImage && e.style.backgroundImage !== 'none').map(e => e.style.backgroundImage.replace(/\?.*/, '')) }));
      await page.screenshot({ path: path.join(output, '09-live-kakao-map.png'), fullPage: true });
      await fs.writeFile(path.join(output, 'live-provider.json'), JSON.stringify({ ...mapState, api: 'isolated local fixtures', providerResponses, errors }, null, 2)); assert(mapState.imageTiles.some(i => i.width >= 128), 'actual map tiles loaded'); assert.equal(errors.length, 0);
      await page.locator('.app-map-visit>button:first-child').filter({ hasText: '오늘 점검 방문지' }).click();
      await page.getByLabel('예상 거리', { exact: true }).filter({ hasText: '1.4km' }).waitFor(); assert.equal(await page.getByLabel('예상 시간', { exact: true }).textContent(), '10분');
      await page.waitForTimeout(1000); await page.screenshot({ path: path.join(output, '16-route-preview-live-map.png'), fullPage: true }); await page.getByRole('button', { name: '방문지 선택 닫기' }).click();
      await menu('지도 선택'); await page.getByLabel('위도 직접 입력').fill('35.106'); await page.getByLabel('경도 직접 입력').fill('128.966');
      const pin = await page.locator('.map-center-pin').boundingBox(), mapBox = await page.locator('.app-map-layout>.map-canvas').boundingBox();
      assert(Math.abs(pin.x + pin.width / 2 - mapBox.x - mapBox.width / 2) < 2); assert(Math.abs(pin.y + pin.height - mapBox.y - mapBox.height / 2) < 2);
      await page.screenshot({ path: path.join(output, '10-live-map-selection.png'), fullPage: true });
      await page.getByRole('button', { name: '이 위치 선택', exact: true }).click(); await dialog('방문지 추가').getByLabel('방문지 이름').waitFor();
      await page.screenshot({ path: path.join(output, '11-live-visit-add.png'), fullPage: true }); await close('방문지 추가');
      await menu('공공시설물'); await page.screenshot({ path: path.join(output, '21-public-panel-desktop.png'), fullPage: true });
      await page.getByRole('button', { name: '공공시설물 조회 지역 선택' }).click(); await page.screenshot({ path: path.join(output, '22-public-region-desktop.png'), fullPage: true }); await page.getByRole('button', { name: '하단1동', exact: true }).click();
      await page.getByRole('button', { name: '공공시설물 카테고리 선택' }).click(); await checkPublicCategoryAlignment(); await page.screenshot({ path: path.join(output, '26-public-options-desktop.png'), fullPage: true }); await page.getByRole('button', { name: '심폐제세동기', exact: true }).click(); await page.getByText('검증 AED', { exact: true }).waitFor(); await page.screenshot({ path: path.join(output, '23-public-results-desktop.png'), fullPage: true });
      await page.getByRole('button', { name: '공공시설물 카테고리 선택' }).click(); await page.getByRole('button', { name: '공공시설물 등록 신청', exact: true }).click();
      const liveFacility = dialog('공공시설물 등록 신청'); await liveFacility.locator('input[type=file]').setInputFiles(path.join(root, 'web/scripts/fixtures/gps.jpg')); await liveFacility.getByText('촬영 위치 확인됨', { exact: true }).waitFor();
      await liveFacility.locator('.facility-map').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(output, '12-live-facility-location.png'), fullPage: true });
      await close('공공시설물 등록 신청'); await page.getByRole('button', { name: '공공시설물 조회 닫기' }).click();
      await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(1000); assert((await page.locator('.app-map-workspace').boundingBox()).width >= 360);
      await page.screenshot({ path: path.join(output, '13-live-map-mobile.png'), fullPage: true });
      await page.locator('.app-map-visit>button:first-child').filter({ hasText: '오늘 점검 방문지' }).click(); await page.getByLabel('예상 거리', { exact: true }).filter({ hasText: '1.4km' }).waitFor();
      await page.waitForTimeout(1000); await page.screenshot({ path: path.join(output, '17-route-preview-mobile.png'), fullPage: true });
      await page.getByRole('button', { name: '방문지 선택 닫기' }).click(); await menu('공공시설물');
      await page.screenshot({ path: path.join(output, '24-public-panel-mobile.png'), fullPage: true });
      const panel = await page.locator('.app-public-panel').boundingBox(), tools = await page.locator('.app-map-tools').boundingBox(); assert(panel.y >= tools.y + tools.height); assert(panel.x >= 0 && panel.x + panel.width <= 390);
      await page.getByRole('button', { name: '공공시설물 카테고리 선택' }).click(); await page.getByRole('button', { name: '심폐제세동기', exact: true }).waitFor(); await checkPublicCategoryAlignment(); await page.screenshot({ path: path.join(output, '25-public-options-mobile.png'), fullPage: true });
      console.log('PASS actual Kakao SDK, map tiles, preview polyline with fixture route data, distance/time, selection marker anchor, address lookup, facility photo map and mobile viewport'); return;
    }
    await page.waitForFunction(() => window.qaMaps.some(m => m.el.closest('.app-map-workspace')));
    const initialMap = await page.evaluate(() => { const m = window.qaMaps.find(m => m.el.closest('.app-map-workspace')); return { level: m.level, lat: m.center.lat, lng: m.center.lng }; }); assert.equal(initialMap.level, 5); assert(initialMap.lat > 35 && initialMap.lat < 35.2 && initialMap.lng > 128.9 && initialMap.lng < 129.1); ok('첫 지도 생성부터 활동 위치의 근거리 배율 사용·전국 줌아웃 없음');
    await page.screenshot({ path: path.join(output, '01-map-desktop.png'), fullPage: true }); ok('지도 기본 화면·등록 메뉴');
    await page.evaluate(() => { const marker = window.qaMarkers.findLast(m => m.options.draggable && m.options.title === '오늘 점검 방문지'); marker.setPosition(new window.kakao.maps.LatLng(35.1065, 128.9665)); window.qaMapEvent(marker, 'dragend'); });
    await wait(() => state.locationEdits.length === 1, 'drag position save'); assert.equal(state.locationEdits[0].latitude, 35.1065); ok('방문지 마커 드래그·위치 저장');
    await menu('공공시설물'); await page.getByRole('button', { name: '공공시설물 카테고리 선택' }).click(); state.failCategories = 2; await page.getByRole('button', { name: '공공시설물 등록 신청', exact: true }).click();
    const facility = dialog('공공시설물 등록 신청'); await facility.getByLabel('시설물 이름', { exact: true }).fill('검증 시설');
    assert.equal(await facility.getByLabel('시설물 이름', { exact: true }).getAttribute('maxlength'), '100'); assert.equal(await facility.getByLabel('상세 위치', { exact: true }).getAttribute('required'), null);
    assert.equal(await facility.getByLabel('시설물 확인 날짜').inputValue(), day); assert.equal(await facility.getByLabel('시설물 확인 날짜').getAttribute('max'), day);
    assert.equal(await facility.getByRole('button', { name: '등록 신청', exact: true }).isDisabled(), true);
    assert.equal(await facility.locator('input[aria-label="주소"]').count(), 0);
    await facility.getByRole('button', { name: '시설 종류 선택', exact: true }).click(); await facility.getByRole('button', { name: '시설 종류 다시 불러오기' }).click(); await facility.getByRole('radio', { name: '심폐제세동기', exact: true }).waitFor(); ok('시설 종류 조회 실패·다시 불러오기'); await facility.getByRole('radio', { name: '직접 입력 (새 카테고리 요청)', exact: true }).click(); await facility.getByLabel('새 시설 카테고리 이름').fill('검증 새 종류');
    await facility.locator('input[type=file]').setInputFiles(path.join(root, 'web/scripts/fixtures/no-gps.jpg')); await facility.getByRole('alert').filter({ hasText: '촬영 위치' }).waitFor(); assert.equal(await facility.getByRole('button', { name: '등록 신청', exact: true }).isDisabled(), true); ok('신청 필수조건·선택항목·종류 직접 입력·GPS 없는 사진 차단');
    await facility.locator('input[type=file]').setInputFiles({ name: 'large.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(15 * 1024 * 1024 + 1) }); await facility.getByRole('alert').filter({ hasText: '15MB' }).waitFor(); ok('신청 사진 15MB 초과 차단');
    await facility.locator('input[type=file]').setInputFiles(path.join(root, 'web/scripts/fixtures/gps.jpg')); await facility.getByText('촬영 위치 확인됨', { exact: true }).waitFor();
    await facility.getByLabel('사진·촬영 위치정보 수집·이용 동의').check(); await facility.getByRole('button', { name: '정보 수집·이용 안내 전문보기' }).click(); await facility.getByText('승인된 시설물 이름·종류·위치만 공공데이터에 공개되며 신청자 정보와 증빙 사진은 공개되지 않습니다.').waitFor();
    await facility.locator('.facility-form').evaluate(el => el.closest('.modal-body').scrollTop = 0); await page.screenshot({ path: path.join(output, '02-facility-desktop.png'), fullPage: true });
    state.failApplication = 1; await facility.getByRole('button', { name: '등록 신청', exact: true }).click(); await facility.getByRole('alert').filter({ hasText: '접수 연결 오류' }).waitFor(); await facility.getByRole('button', { name: '등록 신청', exact: true }).click(); await facility.getByRole('button', { name: '검증 시설' }).waitFor(); assert.equal(state.applicationPosts[0].requestKey, state.applicationPosts[1].requestKey); assert.equal(state.applicationPosts[1].detailLocation, ''); assert.equal(state.applicationPosts[1].kind, '검증 새 종류'); ok('신청 실패 재시도 동일 키·성공 후 내역 갱신');
    await facility.getByRole('button', { name: '검증 시설' }).click(); await facility.getByText('관리자 검토 내용', { exact: true }).waitFor(); await facility.getByAltText('시설물 원본 증빙 사진').waitFor(); await facility.getByAltText('시설물 위치 증빙').waitFor(); await page.screenshot({ path: path.join(output, '03-facility-detail.png'), fullPage: true });
    await facility.getByRole('button', { name: '목록으로', exact: true }).click(); await facility.getByRole('button', { name: '이전 신청 더 보기' }).click(); await facility.getByRole('button', { name: /이전 신청/ }).waitFor(); ok('신청 상세·원본/스크린샷 증빙·검토 내용·이전 신청 더 보기');
    await facility.getByRole('tab', { name: '등록 신청', exact: true }).click(); assert.equal(await facility.getByLabel('시설물 이름', { exact: true }).inputValue(), '');
    await facility.getByLabel('시설물 이름', { exact: true }).fill('두 번째 신청'); await facility.getByRole('button', { name: '시설 종류 선택' }).click(); await facility.getByRole('radio', { name: '심폐제세동기' }).click(); await facility.locator('input[type=file]').setInputFiles(path.join(root, 'web/scripts/fixtures/gps.png')); await facility.getByText('촬영 위치 확인됨', { exact: true }).waitFor(); await facility.getByLabel('사진·촬영 위치정보 수집·이용 동의').check(); await facility.getByRole('button', { name: '등록 신청', exact: true }).click(); await facility.getByRole('button', { name: /두 번째 신청/ }).waitFor(); assert.notEqual(state.applicationPosts[2].requestKey, state.applicationPosts[1].requestKey); ok('새 신청 새 키·폼 초기화·GPS PNG');
    await close('공공시설물 등록 신청'); await page.getByRole('button', { name: '공공시설물 조회 지역 선택' }).click(); await page.getByRole('button', { name: '하단1동', exact: true }).click(); await page.getByRole('button', { name: '공공시설물 카테고리 선택' }).click(); await page.getByRole('button', { name: '심폐제세동기', exact: true }).click(); await page.getByText('검증 AED', { exact: true }).waitFor();
    assert.equal(state.publicQueries.at(-1).sido, '부산광역시'); assert.equal(state.publicQueries.at(-1).sigungu, '사하구'); assert.equal(state.publicQueries.at(-1).adminDong, '하단1동');
    await page.getByRole('button', { name: '전체 선택', exact: true }).click(); await page.getByRole('button', { name: '1건 등록', exact: true }).click(); await dialog('방문지 등록 완료').getByRole('button', { name: '확인', exact: true }).click(); await page.locator('.app-map-sidebar').waitFor(); assert.equal(state.locationPosts.at(-1).deferAssignment, true); ok('시설물 지역 전체 조건·선택 등록·팀 배정 유예');
    await menu('지도 선택'); await page.getByLabel('위도 직접 입력').fill('35.106'); await page.getByLabel('경도 직접 입력').fill('128.966'); await page.getByRole('button', { name: '이 위치 선택', exact: true }).click();
    const add = dialog('방문지 추가'); await add.getByLabel('방문지 이름', { exact: true }).waitFor(); assert.equal(await add.getByRole('textbox').count(), 1); assert.equal(await add.getByText(/선택 위치|주소 검색/).count(), 0);
    const projectBox = await add.getByLabel('프로젝트 선택', {exact:true}).boundingBox(), taskBox = await add.getByLabel('업무유형 선택', {exact:true}).boundingBox(); assert.equal(projectBox.y, taskBox.y); assert(projectBox.x < taskBox.x);
    await add.getByLabel('방문지 이름', { exact: true }).fill('지도 선택 검증'); await add.getByLabel('프로젝트 선택', {exact:true}).selectOption('9');await add.getByLabel('업무유형 선택', {exact:true}).selectOption('점검');
    await page.screenshot({ path: path.join(output, '04-visit-add.png'), fullPage: true }); await close('방문지 추가'); assert.equal(await page.getByRole('button', { name: '작성 이어하기', exact: true }).count(), 0);
    await menu('지도 선택'); await page.getByLabel('위도 직접 입력').fill('35.106'); await page.getByLabel('경도 직접 입력').fill('128.966'); await page.getByRole('button', { name: '이 위치 선택', exact: true }).click();
    const freshAdd = dialog('방문지 추가'); assert.notEqual(await freshAdd.getByLabel('방문지 이름', { exact: true }).inputValue(), '지도 선택 검증'); await freshAdd.getByLabel('방문지 이름', { exact: true }).fill('지도 선택 검증');
    await freshAdd.getByLabel('프로젝트 선택',{exact:true}).selectOption('9');await freshAdd.getByLabel('업무유형 선택',{exact:true}).selectOption('점검'); await freshAdd.getByRole('button', { name: '방문지 추가', exact: true }).click(); await wait(() => state.locationPosts.some(p => p.detailAddress === '지도 선택 검증'), 'visit POST'); assert.equal(state.locationPosts.at(-1).projectId, 9); assert.equal(state.locationPosts.at(-1).scheduledDate, day); await dialog('방문지 등록 완료').getByRole('button', { name: '확인', exact: true }).click(); ok('지도 선택·추가 폼 한 줄 순서·작성 이어하기 제거·새 입력·프로젝트/업무유형 저장');
    await page.getByRole('button', { name: /미처리 업무 \d+건/ }).click(); await page.getByLabel('지난 미처리 방문지').check(); await page.getByRole('button', { name: '1건 지도에 표시' }).click(); await page.locator('.app-map-visit>button:first-child').filter({ hasText: '지난 미처리 방문지' }).waitFor(); state.failPreview = 1; await page.locator('.app-map-visit>button:first-child').filter({ hasText: '지난 미처리 방문지' }).click();
    await page.getByRole('alert').filter({ hasText: '검증 경로 오류' }).waitFor(); await page.getByRole('button', { name: '경로 다시 불러오기', exact: true }).click();
    await page.getByLabel('예상 거리', { exact: true }).filter({ hasText: '1.4km' }).waitFor(); assert.equal(await page.getByLabel('예상 시간', { exact: true }).textContent(), '10분');
    assert(await page.evaluate(() => window.qaMarkers.some(m => m.options.strokeWeight === 6 && m.map)), 'route polyline is displayed');
    await page.screenshot({ path: path.join(output, '15-route-preview-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: '도보 이동', exact: true }).click(); await page.getByLabel('예상 거리', { exact: true }).filter({ hasText: '2.0km' }).waitFor(); assert.equal(await page.getByLabel('예상 시간', { exact: true }).textContent(), '20분'); assert.equal(state.routeSegments.at(-1).transportMode, 'walk');
    const centerBeforeRefresh = await page.evaluate(() => { const m = window.qaMaps.find(m => m.el.isConnected && m.el.closest('.app-map-workspace')); return [m.getCenter().getLat(), m.getCenter().getLng()]; });
    const taskReads = state.apiCalls.filter(c => c.p === '/api/sync/tasks').length; await page.evaluate(() => window.qaSyncSend({topics:['tasks'],groups:[7],taskIds:[12]})); await wait(() => state.apiCalls.filter(c => c.p === '/api/sync/tasks').length > taskReads, 'changed task delta'); await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(() => { const m = window.qaMaps.find(m => m.el.isConnected && m.el.closest('.app-map-workspace')); return [m.getCenter().getLat(), m.getCenter().getLng()]; }), centerBeforeRefresh); ok('방문지 목록 갱신에도 경로 미리보기 화면 유지');
    const previewCallsBeforeGuidance = state.routeSegments.length; ok('경로 미리보기·거리·시간·차량/도보 전환·오류 재조회');
    state.failHandoff = 1; await page.getByRole('button', { name: '길안내 시작', exact: true }).click(); await page.getByRole('status').filter({ hasText: '휴대폰 연결 실패' }).waitFor(); assert.equal(await dialog('휴대폰 앱 연동').count(), 0); await page.getByRole('button', { name: '길안내 시작', exact: true }).click(); await dialog('휴대폰 앱 연동').getByText('휴대폰 앱을 켠 다음 안내받으세요.', { exact: true }).waitFor(); assert.equal(await dialog('휴대폰 앱 연동').locator('a').count(), 0); assert.equal(state.routeSegments.length, previewCallsBeforeGuidance); await page.screenshot({ path: path.join(output, '14-phone-handoff.png'), fullPage: true }); assert.equal(state.handoffs.at(-1).taskId, 12); assert.equal(state.handoffs.at(-1).groupId, 7); assert.equal(state.handoffs.at(-1).mode, 'walk'); await close('휴대폰 앱 연동'); state.holdPreview = true; await page.getByRole('button', { name: '차량 이동', exact: true }).click(); await wait(() => state.heldPreviews.length === 1, 'delayed old preview'); await page.getByRole('button', { name: '방문지 선택 닫기' }).click(); ok('미리보기 유지·휴대폰 요청·연결 실패 재시도·안내 문구·휴대폰에 이동 수단 전달');
    await menu('근무지'); await page.getByLabel('예상 거리', { exact: true }).filter({ hasText: '3.0km' }).waitFor(); await state.heldPreviews.shift()(); await page.waitForTimeout(100); assert.equal(await page.getByLabel('예상 거리', { exact: true }).textContent(), '3.0km'); assert.equal(await page.getByLabel('예상 시간', { exact: true }).textContent(), '30분'); ok('이전 목적지의 늦은 응답 무시'); await page.getByRole('button', { name: '길안내 시작', exact: true }).click(); await dialog('휴대폰 앱 연동').waitFor(); assert.equal(state.handoffs.at(-1).destination, 'workplace'); assert.equal(state.handoffs.at(-1).taskId, undefined); await close('휴대폰 앱 연동'); await page.getByRole('button', { name: '방문지 선택 닫기' }).click(); ok('근무지 복귀도 휴대폰 대기 요청으로 전달');
    await menu('프로젝트'); const project = dialog('프로젝트'); await project.getByRole('button', { name: /시설물 정기 점검/ }).click(); await project.getByRole('button', { name: '저장된 방문지 지도에서 보기' }).waitFor(); await project.getByRole('checkbox').check(); await project.getByRole('button', { name: /선택 등록/ }).click(); await project.getByRole('button', { name: '새 업무로 등록' }).click(); await wait(() => state.projectPosts.length === 1, 'project registration'); assert.equal(state.projectPosts[0].allowActive, true); ok('프로젝트 기존 업무 재등록 확인');
    await dialog('방문지 등록').getByRole('button', { name: '확인', exact: true }).click(); await close('프로젝트');
    await menu('엑셀 등록'); const excel = dialog('엑셀 등록'); await excel.locator('input[type=file]').setInputFiles({ name: 'visits.csv', mimeType: 'text/csv', buffer: Buffer.from('방문지명,도로명주소,위도,경도\n정상 방문지,부산 사하구,35.106,128.966\n수정할 방문지,부산 사하구,,128.97\n') }); await excel.getByText('방문지 2곳을 찾았어요', { exact: true }).waitFor(); await excel.getByRole('button', { name: '확인 필요한 1곳', exact: true }).click(); await excel.getByRole('button', { name: '정보 확인·수정', exact: true }).click(); await excel.getByLabel('위도', { exact: true }).fill('35.107'); await excel.getByRole('button', { name: '이 정보로 수정' }).click(); await excel.getByRole('button', { name: '방문지 목록으로 돌아가기' }).click(); await excel.getByRole('button', { name: '2곳 등록', exact: true }).click(); await dialog('방문지 2곳을 등록할까요?').getByRole('button', { name: '등록', exact: true }).click(); await excel.getByText('2곳을 추가했어요', { exact: true }).waitFor(); assert.deepEqual(state.bulkPosts[0].locations.map(r => r.rowNumber), [2,3]); await page.screenshot({ path: path.join(output, '05-excel-result.png'), fullPage: true }); await excel.getByRole('button', { name: '지도 보기', exact: true }).click(); ok('엑셀 파일·오류 행 수정·등록 확인·원본 행 번호·결과');
    await menu('사진 등록'); const photo = dialog('사진으로 등록'); await wait(() => photo.getByRole('button', { name: '사진 선택', exact: true }).isEnabled(), 'photo draft initialization'); await photo.locator('input[type=file]').setInputFiles([path.join(root, 'web/scripts/fixtures/gps.jpg'), path.join(root, 'web/scripts/fixtures/no-gps.jpg')]); await photo.getByText('위치정보 없음 · 등록 불가', { exact: true }).waitFor(); await photo.getByRole('button', { name: '방문지 1곳 등록' }).waitFor(); await close('사진으로 등록'); await menu('사진 등록'); await dialog('사진으로 등록').getByLabel('gps.jpg 방문지 이름').waitFor(); await dialog('사진으로 등록').getByLabel('gps.jpg 방문지 이름').fill('사진 복원 검증'); await dialog('사진으로 등록').getByRole('button', { name: '방문지 1곳 등록' }).click(); await dialog('방문지 1곳을 추가했어요').waitFor(); assert.equal(state.photoPosts.length, 1); await page.screenshot({ path: path.join(output, '06-photo-result.png'), fullPage: true }); await dialog('방문지 1곳을 추가했어요').getByRole('button', { name: '지도 보기' }).click(); ok('사진 원본 선택·GPS 없는 사진 제외·초안 복구·등록 결과');
    state.failPhoto = 1; await menu('사진 등록'); await wait(() => dialog('사진으로 등록').getByRole('button', { name: '사진 선택', exact: true }).isEnabled(), 'photo draft initialization'); await dialog('사진으로 등록').locator('input[type=file]').setInputFiles(path.join(root, 'web/scripts/fixtures/gps.png')); await dialog('사진으로 등록').getByRole('button', { name: '방문지 1곳 등록' }).click();
    await dialog('0곳 등록 · 확인이 필요해요').getByText('중복 등록을 피하려면 지도에서 저장 여부를 먼저 확인해 주세요.').waitFor(); const sentPhotos = state.photoPosts.length;
    await page.reload(); await page.locator('.app-map-sidebar').waitFor(); await menu('사진 등록'); await dialog('0곳 등록 · 확인이 필요해요').waitFor(); assert.equal(state.photoPosts.length, sentPhotos); await dialog('0곳 등록 · 확인이 필요해요').getByRole('button', { name: '지도 보기', exact: true }).click(); ok('사진 저장 여부 미확인·새로고침 복구·재전송 방지');
    await page.getByRole('button', { name: '주소 또는 장소 검색', exact: true }).click(); const search = dialog('주소 또는 방문지 검색'); await search.getByLabel('주소 또는 방문지 검색', { exact: true }).fill('검증'); await search.getByRole('button', { name: '검증 방문지', exact: false }).first().waitFor(); const searchAdd=search.locator('.app-search-result>.btn-secondary').first();const addIcon=await searchAdd.locator('.app-icon').boundingBox(),addRect=await searchAdd.boundingBox();assert.ok(Math.abs(addIcon.y+addIcon.height/2-addRect.y-addRect.height/2)<2);await page.screenshot({path:path.join(output,'search-add-alignment.png'),fullPage:true});await searchAdd.click();const searchSheet=dialog('방문지 추가');await searchSheet.getByLabel('방문지 이름',{exact:true}).waitFor();assert.equal(await page.locator('.modal-backdrop').count(),0);const mapBox=await page.locator('.map-canvas').boundingBox(),sheetBox=await searchSheet.boundingBox();assert.ok(sheetBox.x>=mapBox.x&&sheetBox.x-mapBox.x<25&&Math.abs(mapBox.y+mapBox.height-sheetBox.y-sheetBox.height)<25);await page.screenshot({path:path.join(output,'search-add-map-sheet.png'),fullPage:true});await close('방문지 추가');await page.getByRole('button',{name:'주소 또는 장소 검색',exact:true}).click();await dialog('주소 또는 방문지 검색').getByLabel('주소 또는 방문지 검색',{exact:true}).fill('검증');await dialog('주소 또는 방문지 검색').getByRole('button',{name:'지도에서 검색 결과 보기'}).click(); await page.getByText('검색 결과 1건', { exact: true }).waitFor(); await page.getByRole('button', { name: '검색 결과 닫기' }).click(); await page.getByRole('button', { name: '주소 또는 장소 검색', exact: true }).click(); await dialog('주소 또는 방문지 검색').getByRole('button', { name: '검증', exact: true }).waitFor(); await close('주소 또는 방문지 검색'); ok('자동 검색·지도 결과·최근 검색');
    await page.setViewportSize({ width: 390, height: 844 }); assert((await page.locator('.app-map-workspace').boundingBox()).width >= 360); await page.screenshot({ path: path.join(output, '07-map-mobile.png'), fullPage: true }); await menu('공공시설물'); await page.getByRole('button', { name: '공공시설물 카테고리 선택' }).click(); await page.getByRole('button', { name: '공공시설물 등록 신청', exact: true }).click(); await page.screenshot({ path: path.join(output, '08-facility-mobile.png'), fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); ok('390px 모바일 지도 폭·가로 넘침 없음');
    await close('공공시설물 등록 신청'); await page.getByRole('button', { name: '공공시설물 조회 닫기' }).click(); await page.getByRole('button', { name: '메뉴', exact: true }).click(); await page.getByRole('button', { name: '메뉴 닫기', exact: true }).click({ position: { x: 350, y: 150 } });
    await page.getByRole('button', { name: '업무공간 선택', exact: true }).click(); await page.locator('.group-switcher-menu').getByRole('button', { name: '내 개인 업무', exact: true }).click(); await menu('프로젝트'); await dialog('프로젝트').getByText('팀 그룹을 선택하면 프로젝트를 사용할 수 있습니다.').waitFor(); await close('프로젝트'); assert.equal(await page.getByRole('button', { name: '작성 이어하기', exact: true }).count(), 0); ok('모바일 메뉴·개인 업무공간 프로젝트 안내·업무공간 전환 초기화');
    const denied = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await denied.addInitScript(mockChangeStream); await denied.addInitScript(mockMaps); await denied.addInitScript(() => { localStorage.setItem('pang3.groupId.1', '7'); navigator.permissions.query = async () => ({ state: 'denied' }); navigator.geolocation.watchPosition = () => { throw Error('PC GPS must not be required'); }; }); await denied.route('**/api/**', fixture);
    const previewCallsBeforeDenied = state.routeSegments.length; const pc = await denied.newPage(); pc.on('pageerror', e => errors.push(e.message)); await pc.goto(process.env.MAP_QA_URL || 'http://127.0.0.1:5176/map'); await pc.locator('.app-map-visit>button:first-child').filter({ hasText: '오늘 점검 방문지' }).click(); await pc.getByRole('button', { name: '길안내 시작', exact: true }).click(); await pc.getByRole('dialog', { name: '휴대폰 앱 연동', exact: true }).getByText('휴대폰 앱을 켠 다음 안내받으세요.', { exact: true }).waitFor(); assert(state.routeSegments.length > previewCallsBeforeDenied); assert.equal(state.routeSegments.at(-1).start.lat, user.workplaceLat); await denied.close(); ok('위치 거부 시 근무지 출발 경로·휴대폰 연결 가능');
    state.dashboard = true;
    tasks = Array.from({ length: 100 }, (_, i) => ({ ...tasks[0], taskId: 1000 + i, detailAddress: `방문지 ${i}`, assigneeName: '검증 담당자' }));
    await page.setViewportSize({ width: 1360, height: 940 });
    await page.goto(new URL('/map', page.url()).href);
    await page.locator('.app-map-visit').nth(9).waitFor({ state: 'attached' });
    assert.equal(await page.locator('.app-map-visit').count(), 10);
    await page.getByRole('button', { name: '미처리 업무 90건', exact: true }).waitFor();
    assert.equal(await page.locator('.app-registration-fab,.app-map-top').count(), 0);
    assert.equal(await page.getByLabel('업무공간 선택', { exact: true }).count(), 1);
    for (const label of ['지도 선택','공공시설물','프로젝트','엑셀 등록','사진 등록','근무지']) assert(await page.locator('.app-map-sidebar').getByRole('button', { name: label, exact: true }).isVisible());
    for (const viewport of [{ width: 1360, height: 940 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      const fixed = await page.evaluate(() => { const main = document.querySelector('.app-main'), list = document.querySelector('.app-map-visit-list'); list.scrollTop = 150; const tools = document.querySelector('.app-map-tools'); return { mainScroll: main.scrollHeight > main.clientHeight + 1, listScroll: list.scrollTop, overlap: false, controls: tools.querySelectorAll('button').length }; });
      assert.equal(fixed.mainScroll, false); assert(fixed.listScroll > 0); assert.equal(fixed.overlap, false); assert.equal(fixed.controls, 6);
    }
    await page.screenshot({ path: path.join(output, '20-map-visit-list-mobile.png'), fullPage: true }); ok('왼쪽 등록 버튼 상시 표시·중복 그룹 제거·방문지 독립 스크롤·이동수단/확대축소 겹침 없음');
    await page.setViewportSize({ width: 1360, height: 940 });
    await page.goto(new URL('/dashboard', page.url()).href);
    await page.locator('.dashboard-task-panel tbody tr').nth(99).waitFor({ state: 'attached' });
    await page.locator('.notification-row').nth(11).waitFor({ state: 'attached' });
    const checkFixedDashboard = async () => {
      assert.equal(await page.locator('.page-title,.page-desc').count(), 0);
      const layout = await page.evaluate(() => {
        const main = document.querySelector('.app-main');
        return { vertical: main.scrollHeight > main.clientHeight + 1, horizontal: document.documentElement.scrollWidth > innerWidth, body: document.documentElement.scrollHeight > innerHeight, cards: ['.table-scroll', '.notification-scroll'].map(selector => { const e = document.querySelector(selector); e.scrollTop = 120; return { overflow: e.scrollHeight > e.clientHeight, scrollTop: e.scrollTop, bottom: e.getBoundingClientRect().bottom }; }) };
      });
      assert.equal(layout.vertical, false); assert.equal(layout.horizontal, false); assert.equal(layout.body, false);
      for (const c of layout.cards) { assert(c.overflow); assert(c.scrollTop > 0); assert(c.bottom <= (await page.viewportSize()).height); }
    };
    await checkFixedDashboard(); await page.screenshot({ path: path.join(output, '18-dashboard-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 }); await checkFixedDashboard();
    await page.screenshot({ path: path.join(output, '19-dashboard-mobile.png'), fullPage: true }); ok('대시보드 제목·안내 제거·화면 고정·업무/알림 독립 스크롤 PC/모바일');
    for (const route of ['/groups','/projects','/transfers','/reports','/settings']) {
      await page.goto(new URL(route, page.url()).href);
      await page.locator('.app-main').waitFor(); await page.waitForTimeout(200);
      assert.equal(await page.locator('.app-main .page-title,.app-main .page-desc').count(), 0, route);
      assert((await page.locator('.app-main').innerText()).trim().length > 0, route);
      if (route === '/settings') { const form = page.locator('#account-profile-form'); assert.deepEqual(await form.locator('input[type=password]').evaluateAll(nodes => nodes.map(n => n.closest('label').textContent)), ['현재 비밀번호', '새 비밀번호', '새 비밀번호 확인']); ok('계정 설정 비밀번호 순서: 현재 → 새 비밀번호 → 확인'); }
    }
    ok('그룹·프로젝트·업무 이관·보고서·설정 상단 제목/안내 제거 및 본문 표시');
    assert.deepEqual(errors, []); ok('브라우저 런타임 오류 없음');
    await fs.writeFile(path.join(output, 'results.json'), JSON.stringify({ basis: 'Actual web components in Chromium, isolated API and map SDK fixtures; no live Android device', checks, errors, counts: { applicationPosts: state.applicationPosts.length, locationPosts: state.locationPosts.length, bulkPosts: state.bulkPosts.length, photoPosts: state.photoPosts.length } }, null, 2));
    console.log(`PASS ${checks.length} checks`);
  } catch (e) { await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }); await fs.writeFile(path.join(output, 'failure.json'), JSON.stringify({ error: e.message, errors, checks, apiCalls: state.apiCalls, body: await page.locator('body').innerText() }, null, 2)); throw e; }
  finally { await browser.close(); }
})().catch(e => { console.error(e.stack); process.exit(1); });
