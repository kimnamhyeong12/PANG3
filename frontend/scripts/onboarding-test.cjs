const assert = require('node:assert/strict');
const path = require('node:path');
const babel = require('../node_modules/@babel/core');
const nativeStyleSheet = require('./native-style-fixture.cjs');
const compile = file => babel.transformFileSync(file, { configFile:false, babelrc:false, plugins:[
  [require.resolve('../node_modules/@babel/plugin-transform-react-jsx'), { runtime:'classic' }],
  require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs'),
] }).code;
function load(file, dependencies) {
  const module = { exports:{} };
  new Function('require','module','exports',compile(path.resolve(__dirname,'..',file)))(name => {
    assert.ok(name in dependencies, `Missing mock ${name}`);return dependencies[name];
  },module,module.exports);
  return module.exports;
}
function hooks(file, extra, props) {
  const slots = [];let cursor = 0, effects = [], tree;
  const depsEqual = (a,b) => a && b && a.length===b.length && a.every((value,index)=>Object.is(value,b[index]));
  const react = {
    useState(initial) { const i=cursor++;if(!slots[i])slots[i]={value:typeof initial==='function'?initial():initial};return [slots[i].value,value=>{slots[i].value=typeof value==='function'?value(slots[i].value):value;}]; },
    useRef(initial) { const i=cursor++;return slots[i]??= {current:initial}; },
    useMemo(fn,deps) { const i=cursor++;if(!slots[i]||!depsEqual(slots[i].deps,deps))slots[i]={deps,value:fn()};return slots[i].value; },
    useCallback(fn,deps) {return react.useMemo(()=>fn,deps);},
    useEffect(fn,deps) { const i=cursor++;if(!slots[i]||!depsEqual(slots[i].deps,deps)){const old=slots[i];slots[i]={deps};effects.push(()=>{old?.cleanup?.();slots[i].cleanup=fn();});} },
    createElement(type,props,...children) {return {type,props:{...props,children}};},
  };
  const module = load(file,{react,'react-native':{
    ...Object.fromEntries(['ActivityIndicator','Modal','StatusBar','Text','TouchableOpacity','View'].map(name=>[name,name])),
    StyleSheet:nativeStyleSheet,AccessibilityInfo:{isReduceMotionEnabled:async()=>true},
  },'../constants/design':{colors:{}},...extra});
  const render=()=>{cursor=0;tree=module.default(props);const pending=effects;effects=[];pending.forEach(effect=>effect());};
  const nodes=(node=tree)=>!node||typeof node!=='object'?[]:[node,...(node.props?.children||[]).flat(Infinity).flatMap(child=>nodes(child))];
  render();return {render,nodes,one:type=>nodes().find(node=>node.type===type),cleanup:()=>slots.forEach(slot=>slot?.cleanup?.())};
}
async function settle(){for(let i=0;i<12;i++)await Promise.resolve();}
(async()=>{
  const storageModule=load('components/onboarding/storage.js',{});
  const writes=[],saved=new Map([['pinwork:onboarding:v1','seen']]);
  const storage={getItem:async key=>saved.get(key),setItem:async(key,value)=>{saved.set(key,value);writes.push([key,value]);}};
  const hostProps={userId:null,children:open=>({type:'App',props:{open}})};
  const host=hooks('components/AppGuideHost.js',{
    '@react-native-async-storage/async-storage':storage,'./OnboardingGuide':{default:'Guide',__esModule:true},'./onboarding/storage':storageModule,
  },hostProps);
  assert.ok(host.one('App'),'login must remain available before onboarding');
  await settle();host.render();assert.equal(host.one('Guide'),undefined);
  hostProps.userId=101;host.render();await settle();host.render();assert.ok(host.one('Guide'),'new account must see the guide even when this device has seen it');
  host.one('Guide').props.onFinish();host.render();await settle();assert.ok(host.one('App'));assert.equal(host.one('Guide'),undefined);
  assert.deepEqual(writes,[[storageModule.guideSeenKey(101),'seen']]);
  host.one('App').props.open();host.render();assert.ok(host.one('App'));assert.ok(host.one('Guide'));
  host.one('Guide').props.onFinish();host.render();assert.ok(host.one('App'));assert.equal(host.one('Guide'),undefined);assert.equal(writes.length,1);
  hostProps.userId=null;host.render();await settle();host.render();assert.equal(host.one('Guide'),undefined);
  hostProps.userId=102;host.render();await settle();host.render();assert.ok(host.one('Guide'),'a second newly registered account must get its own guide');
  host.one('Guide').props.onFinish();host.render();await settle();assert.equal(writes[1][0],storageModule.guideSeenKey(102));
  hostProps.userId=103;host.render();hostProps.userId=101;host.render();await settle();host.render();assert.equal(host.one('Guide'),undefined,'stale account reads must not reopen the guide');
  host.cleanup();
  const restarted=hooks('components/AppGuideHost.js',{'@react-native-async-storage/async-storage':storage,'./OnboardingGuide':{default:'Guide',__esModule:true},'./onboarding/storage':storageModule},{userId:101,children:open=>({type:'App',props:{open}})});
  await settle();restarted.render();assert.ok(restarted.one('App'));assert.equal(restarted.one('Guide'),undefined);restarted.cleanup();
  const broken={getItem:async()=>{throw Error('read');},setItem:async()=>{throw Error('write');}};
  assert.equal(await storageModule.hasSeenGuide(broken,101),false);await storageModule.markGuideSeen(broken,101);
  let finishes=0,backScripts=[];
  const guide=hooks('components/OnboardingGuide.js',{
    'react-native-safe-area-context':{SafeAreaProvider:'SafeAreaProvider',SafeAreaView:'SafeAreaView'},
    'react-native-webview':{WebView:'WebView'},'./onboarding/document':{createGuideDocument:reduced=>`guide-motion-${reduced}`},
  },{onFinish:()=>finishes++});
  await settle();guide.render();const web=guide.one('WebView');
  assert.ok(web.props.source.html.endsWith('true'));assert.equal(web.props.domStorageEnabled,false);
  assert.equal(web.props.onShouldStartLoadWithRequest({url:'about:blank'}),true);
  assert.equal(web.props.onShouldStartLoadWithRequest({url:'https://example.org'}),false);
  web.props.ref.current={injectJavaScript:script=>backScripts.push(script)};
  const message=value=>web.props.onMessage({nativeEvent:{data:JSON.stringify(value)}});
  message({channel:'wrong',type:'finish',reason:'skip'});assert.equal(finishes,0);
  message({channel:'pinwork-onboarding-v1',type:'ready'});guide.render();
  message({channel:'pinwork-onboarding-v1',type:'page',page:2});guide.one('Modal').props.onRequestClose();assert.equal(backScripts.length,1);assert.equal(finishes,0);
  message({channel:'pinwork-onboarding-v1',type:'page',page:0});guide.one('Modal').props.onRequestClose();assert.equal(finishes,1);
  message({channel:'pinwork-onboarding-v1',type:'finish',reason:'complete'});assert.equal(finishes,1,'dismissal must be idempotent');guide.cleanup();
  console.log('Onboarding native checks passed: first launch, persisted dismissal, restart, settings replay, storage failures, reduced motion, bridge validation, Android back and duplicate dismissal.');
})().catch(error=>{console.error(error);process.exitCode=1;});
