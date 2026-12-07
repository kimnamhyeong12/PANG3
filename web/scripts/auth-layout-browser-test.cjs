const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.REVIEW_QA_URL || 'http://127.0.0.1:15177';
const output = path.resolve(__dirname, '../../output/mobile-auth-20261207');
fs.mkdirSync(output, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' } : {}) });
  const results = [], errors = [];
  try {
    const context = await browser.newContext();
    // Keep layout and validation checks independent of live users and email delivery.
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
      if (url.pathname === '/api/auth/social/providers') return route.fulfill({ json: { google: true, kakao: true } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { message: '테스트: 인증 정보를 확인해 주세요.' } });
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    for (const width of [320, 360, 412, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      for (const [route, title] of [['login', '로그인'], ['register', '회원가입'], ['forgot-password', '비밀번호 찾기'], ['reset-password', '비밀번호 재설정'], ['verify-email', '이메일 인증']]) {
        await page.goto(`${base}/${route}`);
        await page.getByRole('heading', { name: title, exact: true }).waitFor();
        await page.evaluate(() => document.fonts.ready);
        const metrics = await page.locator('.auth-card').evaluate(card => {
          const controls = [...card.querySelectorAll('input,select,button,a')];
          return { overflow: document.documentElement.scrollWidth > innerWidth, card: card.getBoundingClientRect().toJSON(), controls: controls.map(el => ({ tag: el.tagName, rect: el.getBoundingClientRect().toJSON(), font: parseFloat(getComputedStyle(el).fontSize) })) };
        });
        assert.equal(metrics.overflow, false, `${route}/${width} horizontal overflow`);
        for (const control of metrics.controls) {
          assert.ok(control.rect.left >= metrics.card.left && control.rect.right <= metrics.card.right + 1, `${route}/${width} control outside card`);
          if (['INPUT', 'SELECT'].includes(control.tag)) { assert.ok(control.font >= 16); assert.ok(control.rect.height >= 44); }
        }
        if (route === 'login') {
          for (const provider of ['Google', '카카오']) {
            const button = page.getByRole('button', { name: `${provider}로 계속하기` });
            await button.waitFor(); assert.ok((await button.boundingBox()).height >= 48);
          }
        }
        await page.screenshot({ path: path.join(output, `${route}-${width}.png`), fullPage: true });
        results.push({ route, width, status: 'PASS' });
      }
    }
    await page.goto(`${base}/login`);
    await page.getByRole('link', { name: '비밀번호 찾기' }).click();
    await page.getByLabel('아이디', { exact: true }).fill('layout-test');
    await page.getByLabel('인증한 이메일').fill('layout@example.com');
    await page.getByRole('button', { name: '재설정 메일 받기' }).click();
    await page.getByText('테스트: 인증 정보를 확인해 주세요.', { exact: true }).waitFor();
    await page.getByRole('link', { name: '로그인으로 돌아가기' }).click();
    await page.getByRole('link', { name: '회원가입', exact: true }).click();
    await page.getByLabel('비밀번호', { exact: true }).fill('local-layout-test');
    await page.getByLabel('비밀번호 확인', { exact: true }).fill('different-password');
    await page.getByText('비밀번호가 일치하지 않습니다.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: '회원가입', exact: true }).isDisabled(), true);
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(output, 'verification.json'), JSON.stringify({ results, navigation: 'PASS', recoveryError: 'PASS', passwordMismatch: 'PASS', pageErrors: errors }, null, 2));
    console.log(`PASS: ${results.length} responsive page checks; navigation, recovery error, password mismatch; no page errors`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
