const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.REVIEW_QA_URL||'http://127.0.0.1:15176',token='a'.repeat(43),out=path.resolve(__dirname,'../../output/invite-handoff-2026-12-03');fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:process.platform==='win32'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 try{
  const errors=[],context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route('**/*',route=>{const u=new URL(route.request().url());if(!['localhost','127.0.0.1'].includes(u.hostname))return route.abort();if(u.pathname.startsWith('/api/'))return route.fulfill({status:401,contentType:'application/json',body:'{}'});return route.continue();});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/join/'+token);
  assert.equal(await page.getByRole('link',{name:'앱 열기'}).getAttribute('href'),'pang3://join?token='+token);
  assert.equal(await page.getByRole('link',{name:/로그인/}).count(),0);
  await page.getByRole('button',{name:'앱 설치'}).click();await page.getByRole('status').filter({hasText:'출시 준비'}).waitFor();
  for(const [width,height] of [[320,740],[390,844],[1280,900]]){
    await page.setViewportSize({width,height});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    for(const name of ['앱 열기','앱 설치'])assert.ok((await page.getByRole(name==='앱 열기'?'link':'button',{name}).boundingBox()).height>=48);
    await page.screenshot({path:path.join(out,`handoff-${width}.png`),fullPage:true});
  }
  await page.goto(base+'/join/invalid');await page.getByRole('heading',{name:'초대 링크를 확인해 주세요.'}).waitFor();assert.equal(await page.getByRole('link',{name:'앱 열기'}).count(),0);
  const android=await browser.newContext({userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/132.0 Mobile Safari/537.36',viewport:{width:390,height:844}});
  const mobile=await android.newPage();mobile.on('pageerror',e=>errors.push(e.message));await mobile.goto(base+'/join/'+token);await mobile.getByRole('link',{name:'앱 열기'}).waitFor();
  const intent=await mobile.getByRole('link',{name:'앱 열기'}).getAttribute('href');assert.ok(intent.startsWith('intent://join?token='+token));assert.ok(intent.includes('package=com.pang3.fieldworkhelper;'));assert.ok(!intent.includes('fallback'),'pre-release must not send to a missing store listing');
  await mobile.waitForTimeout(500);assert.ok(mobile.url().includes('/join/'+token),'blocked intent keeps the recovery screen');
  assert.deepEqual(errors,[]);console.log('PASS: minimal handoff 320/390/1280, Android intent, blocked fallback, pre-release install and invalid links');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
