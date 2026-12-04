// Real web components, isolated local API/SDK fixtures. No production writes.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../../tmp/design-browser-tests/node_modules/playwright-core');
process.env.PLAYWRIGHT_MODULE ||= require.resolve('../../tmp/design-browser-tests/node_modules/playwright-core');
const { mockMaps, mockChangeStream } = require('./map-app-browser-test.cjs');
const root = path.resolve(__dirname, '../..');
const out = path.join(root, 'web/public/guide');
const base = process.env.REVIEW_QA_URL || 'http://127.0.0.1:15176';
fs.mkdirSync(out, { recursive: true });
const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const user = { userId: 1, name: '예제 담당자', loginId: 'example', role: 'USER', workplaceLat: 35.106, workplaceLng: 128.966, workplaceAddress: '예제 근무지' };
const group = { groupId: 7, groupName: '예제 현장팀', personal: false, role: 'LEADER', memberCount: 2 };
const visits = [1, 2, 3].map((n, i) => ({ taskId: n, id: n, assigneeUserId: 1, assigneeName: user.name, detailAddress: `예제 현장 ${String.fromCharCode(65 + i)}`, roadAddress: `예제 위치 ${n}`, taskCategory: '시설물 점검', lat: 35.107 + i * .001, lng: 128.966 + i * .001, status: 'pending', taskStatus: 'pending', workDate: day, scheduledDate: day, createdAt: day + 'T09:00:00' }));
const photos = ['작업 전', '작업 중', '작업 후'].map((slot, index) => ({ index, slot, url: '/api/files/guide.jpg' }));
const record = { ...visits[0], progressId: 21, reportName: '예제 현장 점검 보고서', autoTitle: '예제 현장 점검', mainComment: '시설물 점검 내용을 기록했습니다.', revision: 'example-1', canEdit: true, createdAt: day + 'T10:00:00', progressStatus: 'complete', photos };
const topics = [
  { label: '처음 시작하기', title: '웹에서 업무 시작하기', flows: [{ id: 'start', label: '로그인과 첫 화면', steps: [] }] },
  { label: '방문지 등록', title: '방문지 등록하기', flows: ['검색', '엑셀', '사진'].map((label, i) => ({ id: ['search', 'excel', 'photo'][i], label, steps: [] })) },
  { label: '경로최적화', title: '방문 순서와 길 안내', flows: [{ id: 'route', label: '경로최적화', steps: [] }] },
  { label: '현장 기록', title: '웹에서 사진 확인과 메모 수정', flows: [{ id: 'record', label: '기록 확인·수정', steps: [] }] },
  { label: '그룹·보고서', title: '그룹 초대와 보고서 받기', flows: [{ id: 'invite', label: '그룹 초대', steps: [] }, { id: 'download', label: '보고서 다운로드', steps: [] }] },
];

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  let page, authenticated = false;
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 840 }, deviceScaleFactor: 1 });
    await context.addInitScript('(' + mockMaps.toString().replaceAll('부산 사하구 하단동 검증 주소', '예제 위치').replaceAll('부산 사하구 하단동', '예제 위치').replaceAll('검증 방문지', '예제 현장 D') + ')();');
    await context.addInitScript(mockChangeStream);
    await context.addInitScript(() => {
      localStorage.setItem('pang3.groupId', '7');
      navigator.geolocation.watchPosition = callback => { setTimeout(() => callback({ coords: { latitude: 35.106, longitude: 128.966, accuracy: 5 } }), 0); return 1; };
      navigator.geolocation.getCurrentPosition = callback => callback({ coords: { latitude: 35.106, longitude: 128.966, accuracy: 5 } });
      navigator.geolocation.clearWatch = () => {};
      navigator.permissions.query = async () => ({ state: 'granted', addEventListener() {}, removeEventListener() {} });
    });
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url()), p = url.pathname;
      if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
      if (!p.startsWith('/api/')) return route.continue();
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (p === '/api/auth/refresh') return authenticated ? json({ ...user, accessToken: 'guide-only', expiresAt: '2099-01-01T00:00:00Z' }) : json({}, 401);
      if (p === '/api/auth/social/providers') return json({ google: true, kakao: true });
      if (p === '/api/sync/me') return json(user);
      if (p === '/api/groups/user/1') return json([group]);
      if (p === '/api/groups/7') return json({ ...group, members: [{ ...user, role: 'LEADER' }, { userId: 2, name: '예제 팀원', role: 'MEMBER' }] });
      if (p === '/api/groups/7/members') return json([{ ...user, role: 'LEADER' }, { userId: 2, name: '예제 팀원', role: 'MEMBER' }]);
      if (p === '/api/groups/7/projects') return json([]);
      if (p === '/api/groups/7/invite-links') return json({ url: 'https://pinwork.co.kr/join/' + 'a'.repeat(43) });
      if (p === '/api/locations/group/7') return json(visits);
      if (p.startsWith('/api/sgis/')) return json({ type: 'FeatureCollection', features: [] });
      if (p === '/api/places/search') return json([{ id: 'guide-place', label: '예제 현장 D', place_name: '예제 현장 D', address: '예제 위치 4', roadAddress: '예제 위치 4', lat: 35.111, lng: 128.971 }]);
      if (p === '/api/routes/order') return json({ optimizedLocations: request.postDataJSON().locations });
      if (p === '/api/routes/segment') { const body = request.postDataJSON(); const segment = { path: [body.start, body.end].map(v => ({ latitude: v.lat, longitude: v.lng })), totalDistance: 1200, totalDuration: 600 }; return json({ ...segment, segments: [segment] }); }
      if (p === '/api/navigation-handoffs') return json({ pending: true, requestId: 'guide-only' });
      if (p === '/api/files/guide.jpg') return route.fulfill({ contentType: 'image/jpeg', body: fs.readFileSync(path.join(root, 'ai/test2.jpeg')) });
      if (p === '/api/progress-reports/21') { if (request.method() === 'PATCH') Object.assign(record, request.postDataJSON(), { revision: 'example-2' }); return json(record); }
      if (p === '/api/groups/7/reports') return json([record]);
      if (p === '/api/task-progress/task/1') return json({ progressId: 21 });
      if (p.includes('/transfers/page')) return json({ items: [], hasMore: false });
      return json([]);
    });
    page = await context.newPage(); page.setDefaultTimeout(9000);
    page.on('pageerror', e => errors.push(e.message));
    async function capture(topic, flow, title, description, target, name, frame = null) {
      await target.waitFor({ state: 'visible' });
      await target.scrollIntoViewIfNeeded();
      const bounds = await target.boundingBox();
      const area = frame ? await frame.boundingBox() : { x: 0, y: 0, width: 1280, height: 840 };
      if (!bounds || !area) throw Error('Capture area unavailable: ' + name);
      if (frame) await frame.screenshot({ path: path.join(out, name + '.png') });
      else await page.screenshot({ path: path.join(out, name + '.png') });
      const hotspot = { x: (bounds.x - area.x) / area.width * 100, y: (bounds.y - area.y) / area.height * 100, width: bounds.width / area.width * 100, height: bounds.height / area.height * 100 };
      if (hotspot.x < -1 || hotspot.y < -1 || hotspot.x + hotspot.width > 101 || hotspot.y + hotspot.height > 101) throw Error('Hotspot outside image: ' + name);
      topics[topic].flows.find(f => f.id === flow).steps.push({ title, description, image: '/guide/' + name + '.png', imageWidth: Math.round(area.width), imageHeight: Math.round(area.height), hotspot });
      console.log('Captured ' + name);
    }
    const go = async route => { await page.goto(base + route); };
    const recordFrame = () => {
      let clip;
      return {
        async boundingBox() {
          const panel = await page.locator('.pe-panel').boundingBox();
          const photos = await page.locator('.re-photo-grid').boundingBox();
          const actions = await page.locator('.pe-actions').boundingBox();
          const top = Math.max(80, photos.y - 35);
          clip = { x: panel.x, y: top, width: panel.width, height: Math.min(828, actions.y + actions.height + 16) - top };
          return clip;
        },
        screenshot({ path: file }) { return page.screenshot({ path: file, clip }); },
      };
    };
    await go('/login');
    await capture(0, 'start', '계정이 없다면 회원가입을 누르세요', '이미 계정이 있으면 아이디와 비밀번호를 입력해 로그인하세요. 간편 로그인도 사용할 수 있어요.', page.getByRole('link', { name: '회원가입', exact: true }), 'start-login', page.locator('.login-card'));
    await page.getByRole('link', { name: '회원가입', exact: true }).click();
    await capture(0, 'start', '아이디 중복 확인 후 가입 정보를 입력하세요', '필수 정보를 입력하고 회원가입을 마치세요. 가입이 완료되면 로그인 화면에서 접속할 수 있어요.', page.getByRole('button', { name: /중복 확인/ }), 'start-register', page.locator('.login-card'));
    authenticated = true; await go('/dashboard');
    await page.getByText('예제 위치 1', { exact: true }).waitFor();
    await capture(0, 'start', '지도 메뉴에서 방문지 관리를 시작하세요', '대시보드에서 업무 현황을 확인하고 왼쪽 지도 메뉴로 이동하세요.', page.locator('.sidebar').getByRole('link', { name: '지도', exact: true }), 'start-dashboard');

    await go('/map'); await page.locator('.app-map-visit').first().waitFor();
    await capture(1, 'search', '주소 또는 장소 검색을 누르세요', '웹에서는 지도 왼쪽에 등록 메뉴가 있어요. 사진이나 엑셀로 가져올 때도 이 메뉴에서 시작하세요.', page.getByRole('button', { name: '주소 또는 장소 검색', exact: true }), 'visit-search-open');
    await page.getByRole('button', { name: '주소 또는 장소 검색', exact: true }).click();
    await page.getByRole('textbox', { name: '주소 또는 방문지 검색', exact: true }).fill('예제 현장');
    const add = page.getByRole('button', { name: '예제 현장 D 방문지 추가', exact: true });
    await capture(1, 'search', '검색 결과의 추가 버튼을 누르세요', '이름과 위치를 확인한 뒤 추가를 누르면 등록 정보를 확인하는 화면이 열려요.', add, 'visit-search-result', page.getByRole('dialog', { name: '주소 또는 방문지 검색', exact: true }));
    await add.click();
    const registration = page.getByRole('region', { name: '방문지 추가', exact: true });
    await capture(1, 'search', '방문지 정보를 확인하고 등록하세요', '이름과 업무 종류 등 필요한 정보를 확인하세요. 하루 방문지는 등록 방법을 합해 최대 10곳이에요.', registration.getByRole('button', { name: /등록|추가/ }).last(), 'visit-confirm', registration);

    await go('/map'); await page.getByRole('button', { name: '엑셀 등록', exact: true }).click();
    await capture(1, 'excel', '엑셀 파일을 선택하세요', '웹 지도 왼쪽의 엑셀 등록을 누른 뒤 가져올 파일을 선택하세요.', page.getByRole('button', { name: /엑셀.*선택|파일.*선택/ }).first(), 'visit-excel-file');
    const XLSX = await import('../node_modules/xlsx/xlsx.mjs'); const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['방문지명', '위도', '경도'], ['예제 현장 D', 35.111, 128.971], ['예제 현장 E', 35.112, 128.972]]), '방문지');
    await page.locator('input[type=file]').setInputFiles({ name: '예제_방문지.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(XLSX.write(book, { type: 'array', bookType: 'xlsx' })) });
    await page.getByRole('button', { name: '가져오기 설정', exact: true }).click();
    await capture(1, 'excel', '가져올 항목과 위치 정보를 확인하세요', '방문지 이름·주소·좌표에 해당하는 열을 확인하고 설정 완료를 누르세요.', page.getByRole('button', { name: '설정 완료', exact: true }), 'visit-excel-columns');
    await page.getByRole('button', { name: '설정 완료', exact: true }).click();
    await capture(1, 'excel', '체크한 방문지만 등록하세요', '추가할 항목을 체크하고 등록하세요. 잘못 읽힌 위치는 먼저 수정해야 해요.', page.getByRole('checkbox').first(), 'visit-excel-selection');

    await go('/map'); await page.getByRole('button', { name: '사진 등록', exact: true }).click();
    await capture(1, 'photo', '사진 선택을 누르세요', '웹 지도 왼쪽에서 사진 등록을 누른 뒤 사진을 선택하세요. 한 번에 최대 10장까지 선택할 수 있어요.', page.getByRole('button', { name: /사진 선택|파일 선택/ }).first(), 'visit-photo-select');
    await page.locator('input[type=file]').setInputFiles(path.join(root, 'web/scripts/fixtures/gps.jpg'));
    await capture(1, 'photo', '사진의 이름과 위치를 확인하세요', '촬영 위치를 읽을 수 없는 사진은 위치를 직접 지정하세요. 이름과 위치를 확인한 뒤 등록할 수 있어요.', page.getByRole('button', { name: /등록/ }).last(), 'visit-photo-confirm');

    await go('/map'); await page.locator('.app-map-visit').first().waitFor();
    await capture(2, 'route', '도보 또는 차량을 고르세요', '오른쪽 위 이동 수단을 먼저 선택하세요. 현재 위치를 사용할 수 있도록 위치 권한도 허용해야 해요.', page.getByRole('button', { name: '도보 이동', exact: true }), 'route-mode');
    await capture(2, 'route', '경로최적화를 누르세요', '내 방문지 목록 오른쪽의 경로최적화를 눌러 방문 순서를 정리하세요.', page.getByRole('button', { name: '경로최적화', exact: true }), 'route-optimize');
    await page.locator('.app-map-visit>button:first-child').first().click();
    await capture(2, 'route', '방문지를 고른 뒤 길안내 시작을 누르세요', '웹에서 선택한 안내는 휴대폰 앱으로 연결돼요. 휴대폰에서 핀워크 앱을 켜고 안내를 확인하세요.', page.getByRole('button', { name: '길안내 시작', exact: true }), 'route-start');

    await go('/reports'); await page.getByRole('link', { name: /보고서 보기|수정|열기/ }).first().waitFor();
    await capture(3, 'record', '보고서를 열어 현장 기록을 확인하세요', '보고서 보관함에서 확인할 기록을 선택하세요. 사진 추가·편집은 앱에서 진행하고 웹에서는 저장된 사진과 본문을 확인해요.', page.getByRole('link', { name: /보고서 보기|수정|열기/ }).first(), 'record-open');
    await go('/reports/21/edit'); await page.getByLabel('본문', { exact: true }).waitFor();
    await capture(3, 'record', '사진을 확인하고 본문을 수정하세요', '작업 전·중·후 사진을 확인한 뒤 본문에 작업 내용을 적으세요.', page.getByLabel('본문', { exact: true }), 'record-edit', recordFrame());
    await page.getByLabel('본문', { exact: true }).fill('예제 현장의 시설물을 점검하고 작업 내용을 확인했습니다.');
    await capture(3, 'record', '저장을 눌러 변경 내용을 반영하세요', '저장하면 원본 작업 기록이 바뀌고 앱과 건별 보고서에도 반영돼요.', page.getByRole('button', { name: '저장', exact: true }), 'record-save', recordFrame());

    await go('/groups'); await page.getByRole('button', { name: '그룹 만들기', exact: true }).waitFor();
    await capture(4, 'invite', '팀을 새로 만들 때는 그룹 만들기를 누르세요', '그룹 이름과 활동 지역을 입력해 팀의 업무공간을 만들 수 있어요.', page.getByRole('button', { name: '그룹 만들기', exact: true }), 'group-create');
    await capture(4, 'invite', '그룹 관리로 들어가세요', '이미 만든 그룹에 팀원을 초대하려면 해당 그룹의 그룹 관리를 누르세요.', page.getByRole('button', { name: '그룹 관리', exact: true }), 'group-manage');
    await page.getByRole('button', { name: '그룹 관리', exact: true }).click();
    await capture(4, 'invite', '팀원 초대 버튼을 누르세요', '팀원 관리 오른쪽의 팀원 초대 버튼에서 초대 링크를 만들 수 있어요.', page.getByRole('button', { name: '팀원 초대', exact: true }), 'group-invite');
    await page.getByRole('button', { name: '팀원 초대', exact: true }).click();
    await capture(4, 'invite', '링크를 복사해 팀원에게 전달하세요', '팀원이 링크를 열고 앱에서 그룹 참여를 진행할 수 있어요.', page.getByRole('button', { name: '링크 복사', exact: true }), 'group-invite-copy', page.getByRole('dialog', { name: '팀원 초대', exact: true }));
    await go('/reports');
    await capture(4, 'download', '보고서의 다운로드를 누르세요', '받을 보고서를 확인한 뒤 다운로드를 눌러 파일 형식을 고르세요.', page.getByRole('button', { name: '다운로드', exact: true }).first(), 'report-download');
    await page.getByRole('button', { name: '다운로드', exact: true }).first().click();
    await capture(4, 'download', 'HWPX 또는 HTML을 선택하세요', 'HWPX는 한글 문서로 편집할 때, HTML은 브라우저로 확인할 때 사용할 수 있어요.', page.getByRole('button', { name: 'HWPX', exact: true }).first(), 'report-format');
    if (errors.length) throw Error(errors.join('\n'));
    fs.writeFileSync(path.join(root, 'web/src/lib/landingGuideSteps.json'), JSON.stringify(topics, null, 2));
    console.log('PASS captured actual web UI steps and measured clickable targets.');
  } catch (error) {
    if (page) { await page.screenshot({ path: path.join(root, 'output/guide-capture-failure.png') }); fs.writeFileSync(path.join(root, 'output/guide-capture-failure.txt'), await page.locator('body').innerText()); }
    throw error;
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
