const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.PARITY_QA_URL||'http://127.0.0.1:15176';
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:process.env.CHROME_EXECUTABLE||'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 try {
  const context=await browser.newContext({viewport:{width:390,height:844}});
  let access={enforced:true,state:'EXPIRED',canUseBusiness:false,groupAccess:false};
  await context.route('**/api/**',route=>{
   const path=new URL(route.request().url()).pathname;
   if(!path.startsWith('/api/'))return route.continue();
   let data=[];
   if(path==='/api/auth/refresh')data={userId:1,loginId:'fixture',name:'Fixture',role:'USER',accessToken:'synthetic-fixture',expiresAt:'2099-01-01T00:00:00Z'};
   if(path==='/api/billing/play/status')data=access;
   if(path==='/api/groups/user/1')data=[{groupId:1,groupName:'Personal',personalWorkspace:true}];
   return route.fulfill({status:path.includes('/sync/')?503:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  const page=await context.newPage();
  page.on('pageerror', error => console.error(error.message));
  await page.goto(base+'/dashboard');
  await page.getByRole('heading',{name:'7일 체험이 종료됐어요',exact:true}).waitFor().catch(async error => { console.error(await page.locator('body').innerText()); throw error; });
  assert.equal(await page.getByRole('link',{name:'계정 설정·탈퇴',exact:true}).count(),1);
  assert.equal(await page.getByRole('link',{name:'고객센터',exact:true}).count(),1);
  await page.goto(base+'/support');
  await page.getByRole('heading',{name:'문의하기',exact:true}).waitFor();
  assert.equal(await page.getByText('7일 체험이 종료됐어요',{exact:true}).count(),0);
  access={enforced:true,state:'TRIAL',canUseBusiness:true,groupAccess:false,visitsRemaining:7,reportsRemaining:7,trialEndsAt:'2099-01-01T00:00:00Z'};
  await page.goto(base+'/groups');
  await page.getByRole('heading',{name:'핀워크 구독 안내',exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'개인 업무 계속하기',exact:true}).count(),1);
  access={};
  await page.goto(base+'/dashboard');
  await page.getByRole('heading',{name:'이용 상태를 확인하지 못했습니다',exact:true}).waitFor();
  await context.close();
  console.log('PASS web subscription access: expiry locks business, support/account links remain available, shared groups require subscription, malformed status fails closed');
 } finally {await browser.close();}
})().catch(error=>{console.error(error.stack || error.message);process.exitCode=1;});
