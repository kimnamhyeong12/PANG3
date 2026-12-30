const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '../../tmp/design-browser-tests/node_modules/playwright-core');
const base = process.env.REVIEW_QA_URL || 'http://127.0.0.1:15180';

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
  try {
    const context = await browser.newContext();
    let userId = 1;
    let groups = [{ groupId: 7, groupName: '개인', personal: true }, { groupId: 8, groupName: '현장팀', personal: false }];
    let expired = false;
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      const json = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.pathname === '/api/auth/refresh') return json({ userId, name: '테스트', role: 'USER', accessToken: 'fixture', expiresAt: '2099-01-01T00:00:00Z' });
      if (url.pathname === '/api/billing/play/status') return json({ enforced: true, canUseBusiness: !expired, groupAccess: !expired, state: expired ? 'EXPIRED' : 'SUBSCRIBED' });
      if (url.pathname.startsWith('/api/groups/user/')) return json(groups);
      if (url.pathname === '/api/sync/events') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': connected\n\n' });
      return json([]);
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const workspace = () => page.getByRole('button', { name: '업무공간 선택', exact: true });
    await page.goto(base + '/');
    await page.waitForURL('**/dashboard');
    await workspace().waitFor();
    assert.match(await workspace().innerText(), /내 개인 업무/);
    await workspace().click();
    await page.getByRole('button', { name: '현장팀', exact: true }).click();
    await page.reload();
    await workspace().waitFor();
    assert.match(await workspace().innerText(), /현장팀/);
    await page.goto(base + '/groups/select');
    await page.waitForURL('**/dashboard');
    await workspace().waitFor();
    assert.match(await workspace().innerText(), /현장팀/);
    userId = 2;
    await page.reload();
    await workspace().waitFor();
    assert.match(await workspace().innerText(), /내 개인 업무/);
    userId = 1;
    groups = groups.filter(group => group.personal);
    await page.reload();
    await workspace().waitFor();
    assert.match(await workspace().innerText(), /내 개인 업무/);
    expired = true;
    await page.reload();
    await workspace().waitFor();
    assert.equal(await page.getByRole('heading', { name: '7일 체험이 종료됐어요' }).count(), 0);
    await page.goto(base + '/subscription');
    await page.waitForURL('**/dashboard');
    await workspace().waitFor();
    const output = path.resolve(__dirname, '../../output/free-release-layout');
    fs.mkdirSync(output, { recursive: true });
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.equal(await page.getByText('구독 상태 다시 확인', { exact: true }).count(), 0);
      await page.screenshot({ path: path.join(output, `free-${width}.png`), fullPage: true });
    }
    await page.setViewportSize({ width:1440, height:1000 });
    await page.getByRole('button', { name: '로그아웃', exact:true }).click();
    await page.waitForURL('**/login');
    await page.getByRole('heading', { name: '로그인', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS automatic entry, saved workspace, old bookmark, account separation, removed group, free access after legacy trial expiry and old subscription bookmark redirect');
    await context.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
