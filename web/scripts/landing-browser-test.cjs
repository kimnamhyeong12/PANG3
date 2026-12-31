const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '../../tmp/design-browser-tests/node_modules/playwright-core');
const base = process.env.REVIEW_QA_URL || 'http://127.0.0.1:15176';
const out = path.resolve(__dirname, '../../output/landing-revision');
const topics = require('../src/lib/landingGuideSteps.json');
const manifest = require('../src/lib/reportSamplePreview.json');
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const errors = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!['127.0.0.1', 'localhost', new URL(base).hostname].includes(url.hostname)) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      return route.fulfill({ status: url.pathname === '/api/auth/refresh' ? 401 : 200, contentType: 'application/json', body: '[]' });
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    for (const [width, height] of [[1440, 1050], [768, 1024], [390, 844], [320, 740]]) {
      await page.setViewportSize({ width, height });
      await page.goto(base + '/');
      await page.getByRole('heading', { name: /현장 업무를.*앱 하나에/ }).waitFor();
      assert.match(await page.locator('.pw-hero-copy').innerText(), /핀워크 하나로 가능해요/);
      assert.equal(await page.getByRole('link', { name: /핀워크 시작하기/ }).count(), 0);
      assert.equal(await page.getByRole('button', { name: '화면 미리보기', exact: true }).count(), 0);
      assert.equal(await page.locator('.pw-nav-actions a span').count(), 0);
      assert.equal(await page.getByText('실제 화면 구성을 바탕으로 한 예시', { exact: true }).count(), 0);
      assert.equal(await page.locator('#customer-support').count(), 0);
      assert.equal(await page.locator('.pw-feature-card').count(), 4);
      assert.match(await page.locator('#feature-route').innerText(), /추천 경로를 확인하고.*효율적으로 방문하세요/s);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `overflow ${width}`);
      const pins = page.locator('.pw-route-pin');
      await pins.nth(2).click();
      assert.equal(await pins.nth(2).getAttribute('aria-pressed'), 'true');
      await page.screenshot({ path: path.join(out, `hero-${width}.png`) });
      await page.locator('#usage-guide').scrollIntoViewIfNeeded();
      await page.locator('#usage-guide').screenshot({ path: path.join(out, `guide-${width}.png`) });
      await page.locator('#report-sample').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => [...document.querySelectorAll('.pw-hwpx-pages img')].every(img => img.complete && img.naturalWidth > 0));
      assert.equal(await page.locator('#report-sample iframe').count(), 0);
      assert.equal(await page.locator('#report-sample img').count(), manifest.pages.length);
      assert.ok((await page.locator('.pw-hwpx-pages').boundingBox()).height > 350);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `sample overflow ${width}`);
      await page.locator('#report-sample').screenshot({ path: path.join(out, `sample-${width}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 1050 });
    const panel = page.locator('#pw-guide-panel');
    assert.equal(await page.getByRole('tab', { name: '처음 시작하기', exact: true }).count(), 0);
    assert.equal(await page.getByRole('link', { name: '처음 시작하기', exact: true }).count(), 0);
    assert.equal(await page.getByRole('tablist', { name: '사용 가이드 항목' }).getByRole('tab').count(), 4);
    for (let i = 0; i < topics.length; i++) {
      await page.getByRole('tablist', { name: '사용 가이드 항목' }).getByRole('tab').nth(i).click();
      for (const flow of topics[i].flows) {
        if (topics[i].flows.length > 1) await panel.getByRole('button', { name: flow.label, exact: true }).click();
        for (let step = 0; step < flow.steps.length; step++) {
          await panel.locator('.pw-guide-step-list button').nth(step).click();
          const frame = page.frameLocator('iframe.pw-guide-frame');
          assert.equal(await panel.locator('iframe').getAttribute('src'), flow.steps[step].document);
          const selector = '.' + flow.steps[step].sourceClass.trim().split(/\s+/).join('.');
          await frame.locator(selector).first().waitFor();
          assert.ok((await frame.locator('body').innerText()).trim().length > 0);
          assert.equal(await frame.locator('script').count(), 0);
          if (await frame.locator('.app-icon').count()) assert.equal(await frame.locator('body').evaluate(async element => { await element.ownerDocument.fonts.ready; return [...element.ownerDocument.fonts].some(font => font.family === 'PinworkIonicons' && font.status === 'loaded'); }), true);
          assert.equal(await panel.locator('.pgd, .pgd-target, .pw-guide-expand').count(), 0);
          assert.equal(await page.getByText('파란색으로 표시된 부분을 확인하세요.', { exact: true }).count(), 0);
          if (['record-edit', 'visit-excel-selection', 'group-invite'].includes(flow.steps[step].view)) await panel.locator('iframe').screenshot({ path: path.join(out, flow.steps[step].view + '.png') });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        }
      }
    }
    assert.equal(await page.getByRole('button', { name: /현재 단계 화면 크게 보기/ }).count(), 0);
    assert.equal(await page.locator('.pw-guide-zoom').count(), 0);
    await page.getByRole('button', { name: '사용 가이드 하위 메뉴', exact: true }).click();
    await page.getByRole('link', { name: '그룹 초대와 보고서 만들기', exact: true }).click();
    assert.equal(await page.getByRole('tab', { name: '그룹·보고서', exact: true }).getAttribute('aria-selected'), 'true');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'HWPX 샘플 다운로드', exact: true }).click();
    const download = await downloadPromise;
    const file = path.join(out, 'sample.hwpx'); await download.saveAs(file);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), manifest.sha256);
    await page.locator('.pw-site-footer').getByRole('link', { name: '고객센터', exact: true }).click();
    await page.waitForURL('**/help');
    await page.getByRole('heading', { name: '고객센터', exact: true }).waitFor();
    await page.locator('summary').filter({ hasText: '무료로 이용할 수 있나요?' }).click();
    await page.getByText(/현재 핀워크는 구독 없이 무료로 이용할 수 있어요/).waitFor();
    await page.getByText(/지도·검색·길 안내는 전체 이용량 한도에 도달하면 잠시 제한/).waitFor();
    await page.getByRole('tab', { name: '앱 문제 해결', exact: true }).click();
    await page.locator('summary').filter({ hasText: '현재 위치가 나오지 않거나 정확하지 않아요.' }).waitFor();
    await page.setViewportSize({ width: 320, height: 740 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(out, 'help-mobile.png'), fullPage: true });
    await page.getByRole('link', { name: /고객센터 문의하기/ }).click();
    await page.waitForURL('**/login');
    await page.getByRole('heading', { name: '로그인', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS hero copy, single login entry, actual frontend HTML/styles for every guide step, vector HWPX preview/download, separate help page and mobile layouts');
  } finally { await browser.close(); }
})().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
