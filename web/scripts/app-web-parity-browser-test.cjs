const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {mockMaps}=require('./map-app-browser-test.cjs');
const base=process.env.PARITY_QA_URL||'http://127.0.0.1:15176',out=path.resolve(__dirname,'../../output/app-web-parity-2026-12-03');
const auth=pending=>({userId:1,loginId:'fixture',name:'테스트',role:'USER',socialProfilePending:pending,accessToken:'fixture-access',expiresAt:'2099-01-01T00:00:00Z'});
(async()=>{
 await fs.mkdir(out,{recursive:true});const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:process.platform==='win32'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 const errors=[];
 async function fixture({signed=false,socialPending=false}={}){
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.addInitScript(mockMaps);
  await context.addInitScript(()=>{localStorage.setItem('pang3.groupId.1','7');navigator.permissions.query=async()=>({state:'denied'});
   window.open=()=>{window.qaPopup={closed:false,opener:window,location:{href:''},close(){this.closed=true;}};return window.qaPopup;};});
  const state={signed,pending:socialPending,capacity:4,bulk:[],photos:[],register:[],profiles:[],starts:[],polls:[],calls:[],failCapacity:false};
  await context.route('**/api/**',async route=>{
   const request=route.request(),url=new URL(request.url()),p=url.pathname;
   if(!p.startsWith('/api/'))return route.continue();
   state.calls.push(p);
   const send=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
   if(p==='/api/maps/usage/permit')return send({allowed:true,units:request.postDataJSON().units,validUntil:'2099-01-01T00:00:00Z'});
   if(p==='/api/maps/local/geo/coord2address.json')return send({documents:[{road_address:{address_name:'부산 사하구 하단동 검증 주소'}}]});
   if(p==='/api/billing/play/status')return send({enforced:false,canUseBusiness:true,groupAccess:true});
   if(p==='/api/auth/refresh')return state.signed?send(auth(state.pending)):send({},401);
   if(p==='/api/auth/login'){state.signed=true;return send(auth(false));}
   if(p==='/api/auth/logout'){state.signed=false;return send({});}
   if(p==='/api/auth/login-id/availability')return send({available:true});
   if(p==='/api/auth/register'){state.register.push(request.postDataJSON());return send({userId:2});}
   if(p==='/api/auth/social/providers')return send({google:true,kakao:true});
   if(/\/api\/auth\/social\/(google|kakao)\/start/.test(p)){state.starts.push({path:p,headers:request.headers()});return send({flowId:'fixture-flow',pollToken:'fixture-poll',authorizationUrl:'https://accounts.google.com/fixture'});}
   if(p==='/api/auth/social/poll'){state.polls.push(request.headers());state.signed=true;return send(auth(state.pending));}
   if(p==='/api/auth/social/cancel')return send({cancelled:true});
   if(p==='/api/auth/social/complete-profile'){state.profiles.push(request.postDataJSON());state.pending=false;return send(auth(false));}
   if(p==='/api/groups/user/1')return send([{groupId:7,groupName:'현장팀',role:'LEADER',regionSido:'부산광역시',regionSigungu:'사하구'},{groupId:8,groupName:'개인',personal:true}]);
   if(p==='/api/locations/daily-capacity')return state.failCapacity?send({message:'개수 조회 실패'},503):send({limit:10,count:state.capacity});
   if(p==='/api/locations/bulk'){const body=request.postDataJSON();state.bulk.push(body);return send({totalCount:body.locations.length,savedCount:body.locations.length,failedCount:0,failures:[]});}
   if(p==='/api/locations/photos'){state.photos.push(request.postData());return send({taskId:state.photos.length,progressId:100+state.photos.length});}
   if(p==='/api/locations/group/7')return send([{taskId:1,assigneeUserId:1,status:'working',lat:35.1,lng:128.9,adminDong:'하단동'},{taskId:2,assigneeUserId:2,status:'complete',lat:35.11,lng:128.91,adminDong:'하단동'}]);
   if(p==='/api/locations/group/8')return send([{taskId:3,assigneeUserId:1,status:'pending',lat:35.1,lng:128.9}]);
   if(p.includes('/sgis/'))return send({type:'FeatureCollection',features:[]});
   if(p==='/api/sync/events')return route.fulfill({contentType:'text/event-stream',body:': fixture\n\n'});
   if(p==='/api/support/inquiries'||p==='/api/facility-applications')return send({items:[]});
   return send([]);
  });
  const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  const close=context.close.bind(context);context.close=async()=>{await fs.writeFile(path.join(out,'last-page.txt'),page.url()+'\n'+await page.locator('body').innerText());await fs.writeFile(path.join(out,'last-state.json'),JSON.stringify({state,errors},null,2));await close();};return {context,page,state};
 }
 try{
  {const {context,page,state}=await fixture();try{
   await page.goto(base+'/register');await page.getByLabel('아이디',{exact:true}).fill('new-member');await page.getByRole('button',{name:'중복 확인'}).click();await page.getByRole('status').waitFor();
   await page.getByLabel('이름',{exact:true}).fill('새 회원');await page.getByLabel('비밀번호',{exact:true}).fill('fixture-password');await page.getByLabel('비밀번호 확인',{exact:true}).fill('fixture-password');
   await page.getByLabel('아이디',{exact:true}).fill('changed-member');assert.equal(await page.getByRole('button',{name:'회원가입',exact:true}).isDisabled(),true);
   await page.getByRole('button',{name:'중복 확인'}).click();await page.getByRole('button',{name:'회원가입',exact:true}).click();await page.waitForURL('**/login');assert.equal(state.register.length,1);assert.equal(state.register[0].loginId,'changed-member');
   await page.getByRole('status').filter({hasText:'회원가입이 완료'}).waitFor();await page.screenshot({path:path.join(out,'registration-complete.png'),fullPage:true});
   await page.getByRole('link',{name:'회원가입',exact:true}).waitFor();await page.getByRole('button',{name:'카카오로 계속하기'}).waitFor();
  }finally{await context.close();}}
  for(const pending of [false,true]){const {context,page,state}=await fixture({socialPending:pending});try{
   await page.goto(base+'/login');await page.getByRole('button',{name:'Google로 계속하기'}).click();
   if(pending){await page.waitForURL('**/complete-profile');await page.getByLabel('이름',{exact:true}).fill('소셜 새 회원');await page.getByRole('button',{name:'가입 완료',exact:true}).click();assert.equal(state.profiles.length,1);}
   await page.waitForURL('**/dashboard');assert.equal(state.starts.length,1);assert.equal(state.polls[0]['x-auth-client'],'web');assert.equal(await page.evaluate(()=>localStorage.getItem('pang3.user')),null);
   assert.equal(await page.getByRole('heading',{name:'그룹 선택',exact:true}).count(),0);
   const total=page.locator('.stat-card').filter({hasText:'전체 방문지'});await total.getByText('2',{exact:true}).waitFor();
   await page.getByRole('button',{name:'업무공간 선택',exact:true}).click();await page.getByRole('button',{name:'내 개인 업무',exact:true}).click();await total.getByText('1',{exact:true}).waitFor();
   await page.screenshot({path:path.join(out,`social-${pending?'new':'existing'}-dashboard.png`),fullPage:true});
  }finally{await context.close();}}
  {const {context,page,state}=await fixture({signed:true});try{
   await page.goto(base+'/map');await page.locator('.registration-methods').getByRole('button',{name:'엑셀 등록',exact:true}).click();const excel=page.getByRole('dialog',{name:'엑셀 등록',exact:true});
   await excel.getByLabel('엑셀 파일').setInputFiles({name:'visits.csv',mimeType:'text/csv',buffer:Buffer.from('방문지명,도로명주소,위도,경도\n하나,부산 사하구,35.1,128.9\n둘,부산 사하구,35.11,128.91\n셋,부산 사하구,35.12,128.92\n')});
   await excel.getByRole('checkbox',{name:'2행 선택',exact:true}).waitFor();await excel.getByRole('checkbox',{name:'3행 선택',exact:true}).uncheck();assert.equal(await excel.getByRole('checkbox',{name:'3행 선택',exact:true}).isChecked(),false);
   await excel.getByRole('checkbox',{name:'방문지 전체 선택'}).check();await excel.getByRole('checkbox',{name:'방문지 전체 선택'}).uncheck();assert.equal(await excel.getByRole('button',{name:'0곳 등록',exact:true}).isDisabled(),true);
   await excel.getByRole('checkbox',{name:'2행 선택',exact:true}).check();await excel.getByRole('checkbox',{name:'4행 선택',exact:true}).check();await excel.getByRole('button',{name:'2곳 등록',exact:true}).click();
   await page.getByRole('dialog',{name:'방문지 2곳을 등록할까요?'}).getByRole('button',{name:'등록',exact:true}).click();await excel.getByText('2곳을 추가했어요',{exact:true}).waitFor();assert.deepEqual(state.bulk[0].locations.map(r=>r.rowNumber),[2,4]);
   await excel.getByRole('button',{name:'뒤로',exact:true}).click();assert.equal(await excel.getByRole('checkbox',{name:'2행 선택',exact:true}).isDisabled(),true);
   await excel.getByRole('button',{name:'등록 내역 보기',exact:true}).click();await excel.getByRole('button',{name:'지도 보기',exact:true}).click();
   await page.locator('.registration-methods').getByRole('button',{name:'사진 등록',exact:true}).click();const photo=page.getByRole('dialog',{name:'사진으로 등록',exact:true});await photo.getByRole('button',{name:'사진 선택',exact:true}).waitFor();
   const jpg=await fs.readFile(path.resolve(__dirname,'fixtures/gps.jpg'));const files=n=>Array.from({length:n},(_,i)=>({name:`gps-${i}.jpg`,mimeType:'image/jpeg',buffer:jpg}));
   await photo.getByLabel('등록할 사진').setInputFiles(files(11));await photo.getByRole('alert').filter({hasText:'최대 10장'}).waitFor();assert.equal(state.photos.length,0);
   await photo.getByLabel('등록할 사진').setInputFiles(files(7));await photo.getByRole('button',{name:'방문지 7곳 등록',exact:true}).click();await photo.getByRole('alert').filter({hasText:'최대 6개'}).waitFor();assert.equal(state.photos.length,0,'4 existing + 7 must send no photos');
   state.capacity=3;state.failCapacity=true;await photo.getByRole('button',{name:'방문지 7곳 등록',exact:true}).click();await photo.getByRole('alert').filter({hasText:'개수 조회 실패'}).waitFor();assert.equal(state.photos.length,0);
   state.failCapacity=false;await photo.getByRole('button',{name:'방문지 7곳 등록',exact:true}).click();await page.getByRole('dialog',{name:'방문지 7곳을 추가했어요',exact:true}).waitFor();assert.equal(state.photos.length,7);
   await page.screenshot({path:path.join(out,'selected-import-capacity.png'),fullPage:true});
  }finally{await context.close();}}
  assert.deepEqual(errors,[]);console.log('PASS: registration/check invalidation, existing/new social login, workspace counts, Excel selection payload, 11-photo limit, 4+7 rejection, failed capacity, 3+7 success');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
