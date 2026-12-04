// Capture the running web UI and generate public examples from synthetic data only.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../../tmp/design-browser-tests/node_modules/playwright-core');
const root = path.resolve(__dirname, '../..');
const assets = path.join(root, 'web/public/samples');
const base = process.env.REVIEW_QA_URL || 'http://127.0.0.1:15176';
fs.mkdirSync(assets, { recursive: true });
const day = '2026-12-04';
const tasks = [
  ['예제 현장 A', '현장점검', 'complete'],
  ['예제 현장 B', '현장점검', 'working'],
  ['예제 현장 C', '현장점검', 'pending'],
  ['예제 현장 D', '가로수', 'complete'],
  ['예제 현장 E', '버스정류장', 'pending'],
  ['예제 현장 F', '맨홀뚜껑', 'complete'],
].map(([roadAddress, taskCategory, status], i) => ({ taskId: i + 1, assigneeUserId: 1, assigneeName: '예제 담당자', roadAddress, detailAddress: roadAddress, taskCategory, status, createdAt: day + 'T09:00:00', assignedAt: day + 'T09:00:00', completedAt: status === 'complete' ? day + 'T14:00:00' : null, scheduledDate: day, workDate: day }));

(async () => {
  const { outputFiles } = await require('../node_modules/esbuild').build({ entryPoints: [path.join(root, 'backend/src/main/resources/static/report-runtime/report-html.js')], bundle: true, platform: 'node', format: 'cjs', write: false });
  const Module = require('node:module'); const m = new Module('sample-renderer'); m._compile(outputFiles[0].text, 'sample-renderer.cjs');
  const photo = fs.readFileSync(path.join(root, 'ai/test2.jpeg'));
  const payload = {
    report: { title: '시설물 점검 보고서 · 샘플', status: 'FINAL', version: 1, groupBy: 'category', createdAt: day + 'T15:00:00' },
    project: { name: '정기 시설물 점검', groupName: '핀워크 예제팀' },
    summary: { totalCount: 1, authors: ['예제 담당자'] },
    sections: [{ label: '보도 점검', items: [{ title: '보도블록 점검', address: '예제 현장 A구간', completedAt: day + 'T14:00:00', category: '시설물 점검', author: { name: '예제 담당자' }, comment: '보도블록 상태를 확인하고 점검 내용을 기록했습니다.\n이 문서는 기능 확인용 예제 데이터로 생성했습니다. 작업 전·중·후 칸에는 사진 배치를 확인할 수 있도록 동일한 예제 사진을 사용했습니다.', photos: ['작업 전', '작업 중', '작업 후'].map(slot => ({ slot, url: '/sample/photo', comment: '' })) }] }],
  };
  fs.writeFileSync(path.join(assets, 'pinwork-report.html'), m.exports.renderReportHtml(payload, new Map([['/sample/photo', 'data:image/jpeg;base64,' + photo.toString('base64')]]), new Date('2026-12-04T06:00:00Z')));
  // Same sample payload for the actual HWPX exporter, with local image assets.
  fs.writeFileSync(path.join(root, 'output/pinwork-landing-report-payload.json'), JSON.stringify({ ...payload, output_path: path.join(assets, 'pinwork-report.hwpx'), sections: payload.sections.map(section => ({ ...section, items: section.items.map(item => ({ ...item, photo_files: item.photos.map(p => ({ path: path.join(root, 'ai/test2.jpeg'), slot: p.slot })) })) })) }, null, 2));

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const errors = [];
    await context.route('**/*', route => {
      const u = new URL(route.request().url());
      if (!['localhost', '127.0.0.1'].includes(u.hostname)) return route.abort();
      if (!u.pathname.startsWith('/api/')) return route.continue();
      const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
      if (u.pathname === '/api/auth/refresh') return json({ userId: 1, name: '예제 담당자', loginId: 'sample', role: 'USER', accessToken: 'example-only', expiresAt: '2099-01-01T00:00:00Z' });
      if (u.pathname === '/api/groups/user/1') return json([{ groupId: 7, groupName: '핀워크 예제팀', personal: false }]);
      if (u.pathname === '/api/locations/group/7') return json(tasks);
      if (u.pathname === '/api/groups/7/transfers') return json([]);
      return json({ items: [], hasMore: false });
    });
    await context.addInitScript(() => { localStorage.setItem('pang3.groupId', '7'); window.EventSource = class { addEventListener() {} removeEventListener() {} close() {} }; });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '/');
    const compactHtml = await page.evaluate(async ({ source, payload, photo }) => {
      const module = { exports: {} };
      new Function('module', source)(module);
      return module.exports.buildHtmlReport({ assets: [{ path: '/sample/photo' }], payload }, async () => ({ data: photo }), () => {});
    }, { source: outputFiles[0].text, payload, photo: photo.toString('base64') });
    fs.writeFileSync(path.join(assets, 'pinwork-report.html'), compactHtml);
    await page.goto(base + '/dashboard');
    await page.getByText('예제 현장 A', { exact: true }).waitFor();
    await page.locator('.stat-value').first().getByText('6', { exact: true }).waitFor();
    await page.screenshot({ path: path.join(assets, 'web-dashboard.png') });
    await page.goto(base + '/samples/pinwork-report.html');
    await page.locator('.rp-card').waitFor();
    await page.setViewportSize({ width: 1080, height: 1120 });
    await page.locator('.rp').screenshot({ path: path.join(assets, 'report-preview.png') });
    // Native app screenshots are captured separately from the actual phone.
    // Never replace them with the onboarding document during asset regeneration.
    if (errors.length) throw Error(errors.join('\n'));
    console.log('Captured real web dashboard and production HTML report with synthetic data.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
