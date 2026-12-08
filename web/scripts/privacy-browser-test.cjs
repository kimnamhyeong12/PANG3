const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '../../tmp/design-browser-tests/node_modules/playwright-core');
(async () => {
  const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
  const results=[],errors=[];
  try {
    const page=await browser.newPage();
    page.on('pageerror', e=>errors.push(e.message));
    await page.route('**/api/**',route=>route.fulfill({status:401,json:{message:'인증 필요'}}));
    for(const width of [320,412,1280]) for(const route of ['privacy','account-deletion']) {
      await page.setViewportSize({width,height:844});
      await page.goto(`${process.env.PRIVACY_QA_URL||'http://127.0.0.1:15178'}/${route}`);
      await page.getByRole('heading',{level:1,name:route==='privacy'?'핀워크 개인정보처리방침':'핀워크 계정 및 자료 삭제',exact:true}).waitFor();
      assert.ok((await page.locator('main').innerText()).includes('pang3.apps@gmail.com'));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
      if(route==='account-deletion') {
        assert.equal(await page.getByRole('link',{name:'로그인하고 계정 탈퇴하기'}).getAttribute('href'),'/settings');
        assert.ok((await page.getByRole('link',{name:'이메일로 삭제 요청'}).getAttribute('href')).startsWith('mailto:pang3.apps@gmail.com?subject='));
      }
      results.push({route,width,status:'PASS'});
    }
    await page.getByRole('link',{name:'로그인하고 계정 탈퇴하기'}).click();
    await page.getByRole('heading',{name:'로그인',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    const file=path.resolve(__dirname,'../../output/privacy-browser-verification-20261208.json');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify({results,loginRedirect:'PASS',errors},null,2));
    console.log('PASS: public privacy/deletion pages, three widths, deletion links, login redirect; no page errors');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
