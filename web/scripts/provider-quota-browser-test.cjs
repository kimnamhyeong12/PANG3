// Real modules in Chromium, entirely synthetic API/SDK responses. No provider traffic.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {mockMaps}=require('./map-app-browser-test.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
  try {
    const context=await browser.newContext();await context.addInitScript(mockMaps);
    await context.route('**/quota-browser-fixture.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><div id="fixture"></div>'}));
    let denied=true,permits=0;const reads=[],errors=[];
    await context.route('**/api/**',route=>{
      const request=route.request(),url=new URL(request.url()),p=url.pathname;reads.push(p);
      if(!p.startsWith('/api/'))return route.continue();
      const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      if(p==='/api/auth/refresh')return json({userId:1,name:'quota fixture',accessToken:'synthetic',expiresAt:'2099-01-01T00:00:00Z'});
      if(p==='/api/billing/play/status')return json({enforced:false,canUseBusiness:true,groupAccess:true});
      if(p==='/api/maps/usage/permit'){
        permits++;
        return denied?json({code:'GLOBAL_FREE_QUOTA_EXHAUSTED',message:'오늘 지도 사용량을 모두 사용했어요.'},429)
          :json({allowed:true,units:request.postDataJSON().units,validUntil:'2099-01-01T00:00:00Z'});
      }
      if(p.startsWith('/api/maps/local/'))return denied?json({code:'GLOBAL_FREE_QUOTA_EXHAUSTED',message:'오늘 검색 사용량을 모두 사용했어요.'},429)
        :json({documents:[{id:'fixture',place_name:'검증 장소',address_name:'부산 사하구',x:'128.96',y:'35.10'}],meta:{is_end:true}});
      return json([]);
    });
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    page.on('requestfailed',request=>console.error('LOCAL_REQUEST_FAILED',request.url(),request.failure()?.errorText));
    await page.goto(new URL('/quota-browser-fixture.html',process.env.MAP_QA_URL || 'http://127.0.0.1:5189').href);
    const attempt=()=>page.evaluate(async()=>{
      try{const {loadKakaoMaps}=await import('/src/lib/kakaoLoader.js');const k=await loadKakaoMaps();new k.maps.Map(document.createElement('div'),{center:new k.maps.LatLng(35.1,128.96),level:5});return {ok:true,maps:window.qaMaps.length};}
      catch(error){return {ok:false,message:error.message,maps:window.qaMaps.length};}
    });
    const first=await attempt();assert.equal(first.ok,false);assert.equal(first.maps,0);assert.match(first.message,/사용량/);
    denied=false;const admitted=await attempt();assert.equal(admitted.ok,true);assert.equal(admitted.maps,1);
    const search=await page.evaluate(async()=>{const {searchPlaces}=await import('/src/lib/placeSearch.js');return searchPlaces('검증 장소');});
    assert.ok(search.length);assert.ok(reads.includes('/api/maps/local/search/keyword.json'));
    denied=true;let stopped=false;
    for(let i=0;i<20;i++){const result=await attempt();if(!result.ok){stopped=true;assert.equal(result.maps,10);break;}}
    assert.equal(stopped,true);
    const deniedSearch=await page.evaluate(async()=>{try{const {searchPlaces}=await import('/src/lib/placeSearch.js');await searchPlaces('검증 장소');return null;}catch(error){return error.data?.code;}});
    assert.equal(deniedSearch,'GLOBAL_FREE_QUOTA_EXHAUSTED');assert.deepEqual(errors,[]);
    const output=path.resolve(__dirname,'../../output/provider-quota-browser.json');await fs.mkdir(path.dirname(output),{recursive:true});
    await fs.writeFile(output,JSON.stringify({checks:['denied SDK creates no map','retry after admission succeeds','prepaid maps never exceed reserved units','search uses authenticated server relay','quota error preserved'],permits,errors},null,2));
    console.log('PASS quota browser: denial, retry, constructor budget, server search, quota message');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
