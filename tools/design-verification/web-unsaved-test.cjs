const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '../../tmp/design-browser-tests/node_modules/playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const out = path.resolve('output/design-verification/web-unsaved');fs.mkdirSync(out,{recursive:true});
(async()=>{
 const root=path.resolve('web/dist');
 const server=http.createServer((req,res)=>{
   const pathname=new URL(req.url,'http://localhost').pathname;
   let file=path.resolve(root,'.'+pathname);
   if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
   if(!fs.existsSync(file)||fs.statSync(file).isDirectory())file=path.join(root,'index.html');
   const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.ttf':'font/ttf','.json':'application/json'}[path.extname(file)]||'application/octet-stream';
   const headers={'Content-Type':mime};
   const security=fs.readFileSync(path.resolve('infra/nginx/pinwork-security.conf'),'utf8');
   for(const match of security.matchAll(/add_header ([\w-]+) "([^"]*)" always;/g))headers[match[1]]=match[2];
   res.writeHead(200,headers);fs.createReadStream(file).pipe(res);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 let browser;
 try {
 browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:process.env.PANG3_TEST_BROWSER||'C:/Users/t0102/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe'}:{})});
 const page=await browser.newPage(); const failures=[];
 page.on('pageerror',e=>failures.push(e.message));
 let record={progressId:11,taskId:1,reportName:'Saved report',mainComment:'Saved body',canEdit:true,revision:'r1',photos:[],createdAt:'2026-12-01',progressStatus:'working',detailAddress:'Visit'};
 const task={id:1,taskId:1,assigneeUserId:7,detailAddress:'Visit',roadAddress:'Address',status:'working',lat:35,lng:129};
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;let data={};
  if(p.includes('/sync/'))return route.fulfill({status:503,body:'{}',headers:{'Access-Control-Allow-Origin':'*'}});
  if(p==='/api/billing/play/status')data={enforced:false,canUseBusiness:true,groupAccess:true};
  else if(p==='/api/auth/refresh')data={userId:7,name:'Test',loginId:'test',role:'USER',accessToken:'synthetic',expiresAt:new Date(Date.now()+3600000).toISOString()};
  else if(p==='/api/groups/user/7')data=[{groupId:1,groupName:'Test group',personalWorkspace:true}];
  else if(p==='/api/locations/group/1')data=[task];
  else if(p==='/api/task-progress/task/1')data=null;
  else if(p==='/api/groups/1/reports')data=[record];
  else if(p==='/api/progress-reports/11') {if(req.method()==='PATCH')record={...record,...req.postDataJSON(),revision:'r2'};data=record;}
  else if(p==='/api/task-progress'&&req.method()==='POST')data={progressId:11};
  else if(p.includes('/reports')||p.includes('/members')||p.includes('/projects'))data=[];
  return route.fulfill({status:req.method()==='OPTIONS'?204:200,contentType:'application/json',body:req.method()==='OPTIONS'?'':JSON.stringify(data),headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS'}});
 });
 await page.addInitScript(()=>localStorage.setItem('pang3.groupId','1'));
 const withDialog=async(accept,action)=>{
  const shown=page.waitForEvent('dialog',{timeout:5000});
  const acting=action();
  const prompt=await shown;
  assert.equal(prompt.type(),'confirm');
  if(accept)await prompt.accept();else await prompt.dismiss();
  await acting;
 };
 await page.goto(base+'/visits/1/report');
 await page.getByLabel('본문').fill('Unsaved new body');
 await withDialog(false,()=>page.getByRole('link',{name:'← 지도로 돌아가기'}).click());
 assert.equal(new URL(page.url()).pathname,'/visits/1/report');assert.equal(await page.getByLabel('본문').inputValue(),'Unsaved new body');
 // Successful save may navigate without a discard prompt.
 await page.getByRole('button',{name:'저장',exact:true}).click();await page.waitForURL('**/reports/11/edit');
 await page.getByLabel('본문',{exact:true}).fill('Unsaved edit');
 await withDialog(false,()=>page.getByRole('link',{name:'← 보고서 보관함'}).click());
 assert.equal(new URL(page.url()).pathname,'/reports/11/edit');assert.equal(await page.getByLabel('본문',{exact:true}).inputValue(),'Unsaved edit');
 await withDialog(true,()=>page.getByRole('link',{name:'← 보고서 보관함'}).click());await page.waitForURL('**/reports');
 await page.getByRole('link',{name:'보기 · 수정'}).click();await page.waitForURL('**/reports/11/edit');
 await page.getByLabel('본문',{exact:true}).fill('Back guard');
 await withDialog(false,()=>page.goBack());await page.waitForURL('**/reports/11/edit');assert.equal(new URL(page.url()).pathname,'/reports/11/edit');
 assert.equal(await page.getByLabel('본문',{exact:true}).inputValue(),'Back guard');
 await page.getByRole('button',{name:'저장',exact:true}).click();await page.getByText('저장했습니다. 앱 기록과 건별 HWPX에도 반영됩니다.').waitFor();
 await page.goBack();await page.waitForURL('**/reports');
 assert.deepEqual(failures,[]);await page.screenshot({path:path.join(out,'reports.png')});
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({status:'PASS',checks:['new draft link cancel','save redirect','edit link cancel preserves content','discard confirmation','browser back cancel','saved back without prompt']},null,2));
 console.log('PASS: actual browser new/edit draft guards, SPA links, back navigation and save redirect');
 } finally {await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
