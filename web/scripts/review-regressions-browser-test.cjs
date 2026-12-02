// Actual web UI with isolated local API/map fixtures. No production/provider calls.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { mockMaps, mockChangeStream } = require('./map-app-browser-test.cjs');
const assert = require('node:assert/strict');
const base = process.env.REVIEW_QA_URL || 'http://127.0.0.1:15173';
const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
(async () => {
  const browser = await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
  const context = await browser.newContext({viewport:{width:1360,height:960}});
  const errors = [];
  let page;
  try {
    await context.route('**/*', route => ['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
    await context.addInitScript(mockMaps); await context.addInitScript(mockChangeStream);
    await context.addInitScript(() => {
      localStorage.setItem('pang3.groupId','7');
      let next=0;const watches=new Map();
      navigator.geolocation.watchPosition=fn=>{const id=++next;watches.set(id,fn);setTimeout(()=>fn({coords:{latitude:35.1,longitude:129,accuracy:5}}),0);return id;};
      navigator.geolocation.clearWatch=id=>watches.delete(id);
      navigator.permissions.query=async()=>({state:'granted',addEventListener(){},removeEventListener(){}});
      window.reviewMove=lat=>watches.forEach(fn=>fn({coords:{latitude:lat,longitude:129,accuracy:5}}));
    });
    const rows=[11,12,13].map((taskId,i)=>({taskId,assigneeUserId:1,detailAddress:`합성 방문지 ${taskId}`,lat:35.11+i*.001,lng:129.01,status:'pending',scheduledDate:i===2?'2020-01-01':day,workDate:day}));
    let orders=0,schedules=0,rejectSchedule=true;
    const transferCalls=[];
    await context.route('**/api/**',async route=>{
      const request=route.request(),url=new URL(request.url()),p=url.pathname;
      if(!['127.0.0.1','localhost'].includes(url.hostname))return route.abort();
      if(!p.startsWith('/api/'))return route.continue();
      const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      if(p==='/api/auth/refresh')return json({userId:1,name:'합성 사용자',loginId:'fixture',role:'USER',accessToken:'fixture',expiresAt:'2099-01-01T00:00:00Z'});
      if(p==='/api/groups/user/1')return json([{groupId:7,groupName:'합성 그룹',personal:false}]);
      if(p.includes('/locations/group/'))return json(rows);
      if(p.startsWith('/api/sgis/'))return json({type:'FeatureCollection',features:[]});
      if(p==='/api/routes/order'){orders++;return json({optimizedLocations:request.postDataJSON().locations.slice().reverse()});}
      if(p==='/api/locations/schedule'){
        schedules++;
        if(rejectSchedule)return json({message:'하루 방문지는 최대 10개입니다.'},400);
        rows[2].scheduledDate=day;return json([rows[2]]);
      }
      if(p.endsWith('/transfers/page')){
        const page=Number(url.searchParams.get('page')),direction=url.searchParams.get('direction');transferCalls.push({page,direction});
        return json({items:Array.from({length:20},(_,i)=>({id:page*20+i+1,taskIds:[11],senderUserId:direction==='outgoing'?1:2,recipientUserId:direction==='outgoing'?2:1,senderName:'보낸 사람',recipientName:'받는 사람',status:'PENDING',requestedAt:'2026-12-02T00:00:00Z'})),hasMore:page===0});
      }
      return json([]);
    });
    page=await context.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
    page.on('console', message=>{if(message.type()==='error')console.error(message.text().slice(0,600));});
    page.on('response', response=>{if(response.status()>=400)console.error('HTTP',response.status(),new URL(response.url()).pathname);});
    await page.goto(base+'/map');await page.locator('.app-map-visit').nth(1).waitFor();
    await page.waitForTimeout(500);assert.equal(orders,0,'opening map must not optimize');
    const optimize=page.getByRole('button',{name:'경로최적화',exact:true});
    await optimize.click();await page.waitForFunction(()=>document.querySelector('.app-map-visit')?.textContent.includes('합성 방문지 12'));
    assert.equal(orders,1);
    await optimize.click();await page.waitForTimeout(150);assert.equal(orders,1,'same origin reuses result');
    await page.evaluate(()=>window.reviewMove(35.1005));await optimize.click();await page.waitForTimeout(150);assert.equal(orders,1,'55m remains inside fixed circle');
    await page.evaluate(()=>window.reviewMove(35.1011));await optimize.click();await page.waitForTimeout(150);assert.equal(orders,2,'122m leaves original circle');
    await page.getByRole('button',{name:/미처리 업무 1건/}).click();
    await page.locator('.app-sheet-scroll input[type=checkbox]').check();
    await page.getByRole('button',{name:'1건 지도에 표시',exact:true}).click();
    await page.getByText('하루 방문지는 최대 10개입니다.').waitFor();
    assert.equal(await page.locator('.app-map-visit').count(),2,'failed schedule preserves map');
    rejectSchedule=false;
    await page.getByRole('button',{name:'1건 지도에 표시',exact:true}).click();
    await page.locator('.app-map-visit').nth(2).waitFor();assert.equal(schedules,2);assert.equal(rows[2].scheduledDate,day);
    await page.goto(base+'/transfers');
    await page.locator('.transfer-item').nth(39).waitFor();
    assert(transferCalls.some(call=>call.page===0&&call.direction==='incoming'));
    assert(transferCalls.some(call=>call.page===1&&call.direction==='incoming'));
    const sentResponse=page.waitForResponse(response=>response.url().includes('/transfers/page')&&response.url().includes('direction=outgoing')&&response.url().includes('page=1'));
    await page.getByRole('button',{name:'보낸 요청',exact:true}).click();await sentResponse;
    await page.locator('.transfer-item').nth(39).waitFor();
    assert(transferCalls.some(call=>call.page===1&&call.direction==='outgoing'));
    assert.deepEqual(errors,[]);
    console.log('PASS: manual optimize, fixed 100m reuse, server scheduling/rollback, direction-filtered 40-row history; no browser runtime errors');
  } catch(error) {
    console.error(JSON.stringify({url:page?.url(),errors,body:page?await page.locator('body').innerText():''}));throw error;
  } finally {await context.close();await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
