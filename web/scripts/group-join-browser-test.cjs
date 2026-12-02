const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.REVIEW_QA_URL||'http://127.0.0.1:15176',token='a'.repeat(43),out=path.resolve(__dirname,'../../output/ux-fixes-2026-12-03');fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1});let authenticated=false,joined=false,expired=false,joinCount=0;const errors=[];
 await context.route('**/*',async route=>{const u=new URL(route.request().url());if(!['localhost','127.0.0.1'].includes(u.hostname))return route.abort();if(!u.pathname.startsWith('/api/'))return route.continue();
  const send=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.pathname==='/api/auth/login')authenticated=true;
  if(u.pathname==='/api/auth/refresh'||u.pathname==='/api/auth/login')return authenticated?send({accessToken:'fixture',expiresAt:'2099-01-01T00:00:00Z',userId:1,loginId:'fixture',name:'테스트',role:'USER'}):send({},401);
  if(u.pathname.endsWith('/join')){joinCount++;joined=true;return send({groupId:7});}
  if(u.pathname.startsWith('/api/group-invite-links/'))return expired?send({message:'만료된 초대 링크입니다.'},410):send({groupId:7,groupName:'합성 현장팀',alreadyMember:false});
  if(u.pathname.includes('/groups/user/'))return send(joined?[{groupId:7,groupName:'합성 현장팀',personal:false,memberCount:2}]:[]);
  if(u.pathname==='/api/sync/events')return route.fulfill({status:200,contentType:'text/event-stream',body:': fixture\n\n'});
  return send([]);
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/join/'+token);
 await page.getByRole('link',{name:'핀워크 앱에서 열기'}).waitFor();assert.equal(await page.getByRole('link',{name:'핀워크 앱에서 열기'}).getAttribute('href'),'pang3://join?token='+token);
 for(const [width,height] of [[320,740],[390,844],[1280,900]]){await page.setViewportSize({width,height});await page.screenshot({path:path.join(out,`invite-${width}.png`),fullPage:true});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false,`no horizontal overflow at ${width}`);for(const name of ['핀워크 앱에서 열기','웹에서 로그인하고 참여하기'])assert.ok((await page.getByRole('link',{name}).boundingBox()).height>=48);}
 await page.setViewportSize({width:390,height:844});await page.getByRole('link',{name:'웹에서 로그인하고 참여하기'}).click();await page.waitForURL('**/login');await page.locator('input').nth(0).fill('fixture');await page.locator('input').nth(1).fill('fixture-password');await page.getByRole('button',{name:'로그인',exact:true}).click();await page.waitForURL('**/join/'+token);await page.getByRole('heading',{name:'합성 현장팀'}).waitFor();await page.screenshot({path:path.join(out,'invite-authenticated.png'),fullPage:true});await page.getByRole('button',{name:'이 그룹에 참여하기'}).click();await page.waitForURL('**/dashboard');assert.equal(joinCount,1);
 expired=true;await page.goto(base+'/join/'+token);await page.getByRole('alert').waitFor();assert.ok((await page.getByRole('alert').innerText()).includes('만료'));assert.equal(await page.getByRole('button',{name:'이 그룹에 참여하기'}).count(),0);
 await page.goto(base+'/join/invalid');await page.getByRole('heading',{name:'초대 링크를 확인해 주세요.'}).waitFor();assert.equal(await page.getByRole('link',{name:'핀워크 앱에서 열기'}).count(),0);
 assert.deepEqual(errors,[]);console.log('PASS: invite layouts 320/390/1280, full-size CTAs, deep link, login return, group join, expired/invalid links; no runtime errors');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
