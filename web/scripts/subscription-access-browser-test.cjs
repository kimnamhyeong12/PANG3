const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PARITY_QA_URL || 'http://127.0.0.1:15176';
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { executablePath: process.env.CHROME_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe' } : {}) });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    let authenticated = true, groupFailure = false, billingCalls = 0;
    await context.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (path === '/api/auth/refresh') return authenticated
        ? json({ userId: 1, loginId: 'fixture', name: 'Fixture', role: 'USER', accessToken: 'synthetic-fixture', expiresAt: '2099-01-01T00:00:00Z' })
        : json({ message: 'Unauthorized' }, 401);
      // A stale/missing billing service must not reintroduce a paywall in the free client.
      if (path.startsWith('/api/billing/')) { billingCalls++; return json({ message: 'Unavailable' }, 503); }
      if (path === '/api/groups/user/1') return groupFailure
        ? json({ message: 'Group access unavailable' }, 503)
        : json([{ groupId: 1, groupName: 'Personal', personalWorkspace: true }, { groupId: 2, groupName: 'Field team' }]);
      if (path === '/api/sync/events') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': connected\n\n' });
      return json([]);
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/dashboard');
    await page.getByRole('button', { name: '업무공간 선택', exact: true }).waitFor();
    await page.goto(base + '/subscription');
    await page.waitForURL('**/dashboard');
    await page.getByRole('button', { name: '업무공간 선택', exact: true }).waitFor();
    await page.goto(base + '/groups');
    await page.getByRole('heading', { name: '그룹 목록', exact: true }).waitFor();
    await page.getByText('Field team', { exact: true }).waitFor();
    await page.goto(base + '/support');
    await page.getByRole('heading', { name: '문의하기', exact: true }).waitFor();
    assert.equal(billingCalls, 0, 'Free routes must not depend on billing status');
    groupFailure = true;
    await page.goto(base + '/dashboard');
    await page.getByText('그룹 정보를 불러오지 못했습니다.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: '업무공간 선택', exact: true }).count(), 0);
    authenticated = false;
    await page.goto(base + '/dashboard');
    await page.waitForURL('**/login');
    await page.getByRole('heading', { name: '로그인', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS free access without billing dependency, legacy subscription redirect, shared groups/support available, group-load and authentication guards preserved');
  } finally { await browser.close(); }
})().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
