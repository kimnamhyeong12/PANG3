const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const babel=require('../node_modules/@babel/core');
const root=path.resolve(__dirname,'..');
function load(relative,deps={}) {
  const code=babel.transformFileSync(path.join(root,relative),{configFile:false,babelrc:false,plugins:[
    [require.resolve('../node_modules/@babel/plugin-transform-react-jsx'),{runtime:'classic'}],
    require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs'),
  ]}).code;
  const module={exports:{}};
  new Function('require','module','exports',code)(name=>{assert.ok(name in deps,`Missing mock ${name}`);return deps[name];},module,module.exports);
  return module.exports;
}
(async()=>{
  const {createProviderPermitPool}=load('utils/providerPermitPool.js');
  let now=1000,calls=0,deny=false;
  const pool=createProviderPermitPool(async units=>{
    calls++;if(deny)throw Error('GLOBAL_FREE_QUOTA_EXHAUSTED');
    return {allowed:true,units,validUntil:new Date(now+10000).toISOString()};
  },{batchSize:2,now:()=>now});
  await Promise.all([pool.ready(),pool.ready(),pool.ready()]);assert.equal(calls,1);
  deny=true;pool.take();await new Promise(setImmediate);pool.take();
  assert.throws(()=>pool.take(),/GLOBAL_FREE_QUOTA_EXHAUSTED/);
  const expiring=createProviderPermitPool(async units=>({allowed:true,units,validUntil:new Date(now+1000).toISOString()}),{now:()=>now});
  await expiring.ready();now+=1001;assert.throws(()=>expiring.take(),/사용량/);
  const malformed=createProviderPermitPool(async units=>({allowed:true,units}),{now:()=>now});
  await assert.rejects(()=>malformed.ready(),/사용량/);

  const {meterMapHtml}=load('utils/meteredMapHtml.js');
  const html=meterMapHtml('<html><head></head><body><script>new kakao.maps.Map(a,b);new window.kakao.maps.Map(c,d);</script></body></html>',2,'2099-01-01T00:00:00Z');
  assert.equal((html.match(/new window\.__pinworkBudgetedMap/g)||[]).length,2);
  let maps=0;const context={window:{kakao:{maps:{Map:function(){maps++;}}}},Date,Reflect,Array};
  vm.runInNewContext(html.match(/<script>(.*?)<\/script>/s)[1],context);
  new context.window.__pinworkBudgetedMap();new context.window.__pinworkBudgetedMap();
  assert.throws(()=>new context.window.__pinworkBudgetedMap(),/使用|사용량/);assert.equal(maps,2);

  let nativeCalls=0,denied=true,admission=null;
  const native=load('modules/kakao-navigation/index.js',{
    react:{createElement:(type,props)=>({type,props})},'react-native':{Platform:{OS:'android'},View:'View'},
    'expo-modules-core':{requireOptionalNativeModule:()=>({previewRoute:()=>{nativeCalls++;return 'preview';},isWalkingMapAvailable:true}),requireNativeViewManager:()=> 'Native'},
    '../../utils/providerUsage':{reserveProviderUsage:async()=>{if(denied)throw Error('quota');}},
    '../../utils/useProviderAdmission':{useProviderAdmission:()=>admission},
  });
  await assert.rejects(()=>native.previewSdkRoute({}),/quota/);assert.equal(nativeCalls,0);
  denied=false;assert.equal(await native.previewSdkRoute({}),'preview');assert.equal(nativeCalls,1);
  assert.equal(native.KakaoWalkingMapView({}),null);
  assert.equal(native.KakaoNavigationView({destination:{previewId:'x'}}).type,'View');
  admission={grant:{allowed:true}};assert.equal(native.KakaoWalkingMapView({}).type,'Native');
  assert.equal(native.KakaoNavigationView({destination:{previewId:'x'}}).type,'Native');

  // A returning destination/source may not reuse an old admission while a new one is pending.
  let cursor=0,effects=[],slots=[],waiting=[];
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  const hooks={
    useState(initial){const i=cursor++;if(!slots[i])slots[i]={value:initial};return [slots[i].value,value=>{slots[i].value=value;}];},
    useRef(initial){const i=cursor++;if(!slots[i])slots[i]={current:initial};return slots[i];},
    useMemo(fn,deps){const i=cursor++;if(!same(slots[i]?.deps,deps))slots[i]={deps,value:fn()};return slots[i].value;},
    useEffect(fn,deps){const i=cursor++;if(!same(slots[i]?.deps,deps)){slots[i]?.cleanup?.();slots[i]={deps};effects.push(()=>{slots[i].cleanup=fn();});}},
  };
  const {useProviderAdmission}=load('utils/useProviderAdmission.js',{react:hooks,'./providerUsage':{reserveProviderUsage:()=>new Promise(resolve=>waiting.push(resolve))}});
  const render=(id,enabled=true)=>{cursor=0;effects=[];const state=useProviderAdmission('navigation',id,1,()=>{},enabled);effects.forEach(fn=>fn());return state;};
  assert.equal(render('A'),null);waiting[0]({allowed:true});await new Promise(setImmediate);assert.ok(render('A').grant);
  assert.equal(render('B'),null);assert.equal(render('A'),null);
  waiting[1]({allowed:true});await new Promise(setImmediate);assert.equal(render('A'),null);
  waiting[2]({allowed:true});await new Promise(setImmediate);assert.ok(render('A').grant);
  assert.equal(render('A',false),null);assert.equal(render('A',true),null);

  const quotaError=Object.assign(Error('오늘 사용량 소진'),{data:{code:'GLOBAL_FREE_QUOTA_EXHAUSTED'}});
  const helper=load('utils/placeSearch.js');let paths=[];
  const webSearch=load('../web/src/lib/placeSearch.js',{
    '../api/client.js':{api:{get:async(p)=>{paths.push(p);if(p.includes('keyword'))throw quotaError;return {documents:[]};}}},
    '../../../frontend/utils/placeSearch.js':helper,
  });
  await assert.rejects(()=>webSearch.searchPlaces('검증 장소'),e=>e===quotaError);
  assert.ok(paths.every(p=>p.startsWith('/api/maps/local/')));
  console.log('provider quota: pool concurrency, denial, expiry, HTML guards, native admission, web relay PASS');
})().catch(error=>{console.error(error);process.exitCode=1;});
