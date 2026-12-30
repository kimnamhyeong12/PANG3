const assert = require('node:assert/strict');
const path = require('node:path');
const babel = require('../node_modules/@babel/core');
const nativeStyleSheet = require('./native-style-fixture.cjs');
const compile = file => babel.transformFileSync(file, { configFile:false, babelrc:false, plugins:[
  [require.resolve('../node_modules/@babel/plugin-transform-react-jsx'), { runtime:'classic' }],
  require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs'),
] }).code;
function load(file, dependencies, timers = { setInterval, clearInterval }) {
  const module = { exports:{} };
  new Function('require','module','exports','setInterval','clearInterval',compile(path.resolve(__dirname,'..',file)))(name => {
    assert.ok(name in dependencies, `Missing mock ${name}`);return dependencies[name];
  },module,module.exports,timers.setInterval,timers.clearInterval);
  return module.exports;
}
function hooks(file, extra, props) {
  const intervals = new Set(), appState = { currentState:'active', addEventListener:()=>({remove(){}}) };
  const timers = { setInterval(fn,ms){const timer={fn,ms};intervals.add(timer);return timer;}, clearInterval(timer){intervals.delete(timer);} };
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
    ...Object.fromEntries(['ActivityIndicator','Modal','ScrollView','StatusBar','Text','TouchableOpacity','View'].map(name=>[name,name])),
    StyleSheet:nativeStyleSheet,AccessibilityInfo:{isReduceMotionEnabled:async()=>true},AppState:appState,
  },'../constants/design':{colors:{}},...extra},timers);
  const render=()=>{cursor=0;tree=module.default(props);const pending=effects;effects=[];pending.forEach(effect=>effect());};
  const nodes=node=>!node||typeof node!=='object'?[]:[node,...(node.props?.children||[]).flat(Infinity).flatMap(child=>nodes(child))];
  render();return {render,appState,tickIntervals:()=>[...intervals].forEach(timer=>timer.fn()),intervals,nodes:()=>nodes(tree),one:type=>nodes(tree).find(node=>node.type===type),cleanup:()=>slots.forEach(slot=>slot?.cleanup?.())};
}
async function settle(){for(let i=0;i<12;i++)await Promise.resolve();}
(async()=>{
  const storageModule=load('components/onboarding/storage.js',{});
  const writes=[],saved=new Map();
  const storage={getItem:async key=>saved.get(key),getAllKeys:async()=>[...saved.keys()],setItem:async(key,value)=>{saved.set(key,value);writes.push([key,value]);}};
  const hostProps={userId:null,children:open=>({type:'App',props:{open}})};
  const host=hooks('components/AppGuideHost.js',{
    '@react-native-async-storage/async-storage':storage,'./OnboardingGuide':{default:'Guide',__esModule:true},'./onboarding/storage':storageModule,
  },hostProps);
  assert.equal(host.one('App'),undefined,'authentication must not mount before the first intro is checked');
  await settle();host.render();assert.ok(host.one('Guide'),'first launch shows the guide before any account exists');
  assert.equal(host.one('App'),undefined);assert.equal(typeof host.one('Guide').props.onLogin,'function');
  host.one('Guide').props.onFinish();host.render();await settle();assert.ok(host.one('App'));assert.equal(host.one('Guide'),undefined);
  assert.deepEqual(writes,[[storageModule.welcomeSeenKey,'seen']]);
  host.one('App').props.open();host.render();assert.ok(host.one('App'));assert.ok(host.one('Guide'));
  host.one('Guide').props.onFinish();host.render();assert.ok(host.one('App'));assert.equal(host.one('Guide'),undefined);assert.equal(writes.length,1);
  hostProps.userId=null;host.render();await settle();host.render();assert.equal(host.one('Guide'),undefined);
  hostProps.userId=102;host.render();await settle();host.render();assert.equal(host.one('Guide'),undefined,'account changes do not repeat a pre-login introduction');
  hostProps.userId=103;host.render();hostProps.userId=101;host.render();await settle();host.render();assert.equal(host.one('Guide'),undefined,'stale account reads must not reopen the guide');
  host.cleanup();
  const restarted=hooks('components/AppGuideHost.js',{'@react-native-async-storage/async-storage':storage,'./OnboardingGuide':{default:'Guide',__esModule:true},'./onboarding/storage':storageModule},{userId:101,children:open=>({type:'App',props:{open}})});
  await settle();restarted.render();assert.ok(restarted.one('App'));assert.equal(restarted.one('Guide'),undefined);restarted.cleanup();
  const broken={getItem:async()=>{throw Error('read');},setItem:async()=>{throw Error('write');}};
  assert.equal(await storageModule.hasSeenWelcome(broken),false);await storageModule.markWelcomeSeen(broken);
  assert.equal(await storageModule.hasSeenWelcome({getItem:async key=>key==='pinwork:onboarding:v1'?'seen':null}),true);
  assert.equal(await storageModule.hasSeenWelcome({getAllKeys:async()=>['pinwork:onboarding:v2:user:99'],getItem:async key=>key==='pinwork:onboarding:v2:user:99'?'seen':null}),true,'old account-based completion migrates without replay');
  const offerModule=load('utils/subscriptionOffer.js',{});
  let accessResult={enforced:false,canUseBusiness:true,groupAccess:true}, accessUnavailable=false, subscriptionRequired;
  const offerProps={userId:null,children:open=>({type:'App',props:{open}})};
  const offers=hooks('components/SubscriptionIntroHost.js',{'@react-native-async-storage/async-storage':storage,
    '../utils/auth':{apiFetch:async()=>({ok:!accessUnavailable,json:async()=>accessResult})},
    '../utils/subscriptionAccess':{subscribeSubscriptionRequired:listener=>{subscriptionRequired=listener;return ()=>{};}},
    '../screens/SubscriptionScreen':{default:'Subscription',__esModule:true},'../utils/subscriptionOffer':offerModule},offerProps);
  await settle();offers.render();assert.ok(offers.one('App'));assert.equal(offers.one('Subscription'),undefined);
  offerProps.userId=101;offers.render();assert.equal(offers.one('App'),undefined,'no map or feature guide may flash while checking the notice');
  await settle();offers.render();assert.ok(offers.one('Subscription'));assert.equal(offers.one('App'),undefined);
  offers.one('Subscription').props.onClose();offers.render();await settle();assert.ok(offers.one('App'));
  assert.equal(saved.get(offerModule.subscriptionNoticeKey(101)),'seen');
  assert.equal(offerModule.subscriptionOffer.productId,'pinwork_premium');
  assert(writes.every(([key])=>key===storageModule.welcomeSeenKey||key===offerModule.subscriptionNoticeKey(101)),'dismissing an offer must not create trial or entitlement data');
  offers.one('App').props.open();offers.render();assert.ok(offers.one('Subscription'));
  offers.one('Subscription').props.onClose();offers.render();
  offerProps.userId=102;offers.render();await settle();offers.render();assert.ok(offers.one('Subscription'),'another account gets its own subscription notice');
  offerProps.userId=null;offers.render();assert.ok(offers.one('App'));assert.equal(offers.one('Subscription'),undefined);
  offerProps.userId=103;offers.render();offerProps.userId=101;offers.render();await settle();offers.render();assert.equal(offers.one('Subscription'),undefined,'stale account checks cannot open another account notice');
  let settingsOpened=0, blocked=0; offerProps.onOpenSettings=()=>settingsOpened++; offerProps.onAccessBlocked=()=>blocked++;
  accessResult={enforced:true,state:'EXPIRED',canUseBusiness:false,groupAccess:false};
  offerProps.userId=104;offers.render();await settle();offers.render();
  assert.ok(offers.one('Subscription')); assert.equal(offers.one('App'),undefined,'expired trial cannot display business data');
  assert.equal(blocked,1,'confirmed access loss must stop background guidance even while the paywall hides the map');
  offers.one('Subscription').props.onClose();offers.render();
  assert.equal(settingsOpened,1);assert.equal(offers.one('App'),undefined,'closing a paywall never unlocks an expired trial');
  offerProps.accountControls=true;offers.render();assert.ok(offers.one('App'),'account deletion and support remain accessible');
  subscriptionRequired();await settle();offers.render();assert.ok(offers.one('App'),'background business 402 must not cover account controls');
  offers.one('App').props.open();offers.render();assert.ok(offers.one('Subscription'),'account controls can explicitly open subscription management');
  offers.one('Subscription').props.onClose();offers.render();assert.ok(offers.one('App'));
  offerProps.accountControls=false;offers.render();
  accessResult={enforced:true,state:'SUBSCRIBED',canUseBusiness:true,groupAccess:true};
  offers.one('Subscription').props.onVerified();await settle();offers.render();assert.ok(offers.one('App'),'verified purchase refreshes the server entitlement');
  assert.equal(blocked,1,'a valid subscription must not stop guidance');
  offerProps.accountControls=true;offers.render();offers.one('App').props.open();offers.render();
  offers.one('Subscription').props.onVerified();await settle();offers.render();
  assert.ok(offers.one('Subscription'),'opening subscription settings must remain visible after automatic restore');
  offers.one('Subscription').props.onClose();offers.render();assert.ok(offers.one('App'));
  offerProps.accountControls=false;offers.render();
  accessUnavailable=true;offerProps.userId=105;offers.render();await settle();offers.render();
  assert.equal(offers.one('App'),undefined,'a failed status request cannot silently grant access');
  assert.equal(blocked,1,'a status outage alone is not confirmed entitlement loss');
  offerProps.accountControls=true;offers.render();assert.ok(offers.one('App'),'support remains reachable during a status outage');
  accessUnavailable=false;accessResult={enforced:true,state:'SUBSCRIBED',canUseBusiness:true,groupAccess:true};
  offerProps.userId=106;offerProps.accountControls=false;saved.set(offerModule.subscriptionNoticeKey(106),'seen');
  offers.render();await settle();offers.render();assert.ok(offers.one('App'));
  accessResult={enforced:true,state:'EXPIRED',canUseBusiness:false,groupAccess:false};
  offers.appState.currentState='background';offers.tickIntervals();await settle();offers.render();assert.ok(offers.one('App'),'background polling must pause');
  offers.appState.currentState='active';offers.tickIntervals();await settle();offers.render();
  assert.ok(offers.one('Subscription'),'expiry must be detected while the app stays active without a resume or business request');
  assert.equal(blocked,2,'active expiry must stop guidance');
  offers.cleanup();assert.equal(offers.intervals.size,0,'access polling must be removed on unmount');
  let closes=0,back,restores=0;
  const screen=hooks('screens/SubscriptionScreen.js',{
    'react-native-safe-area-context':{SafeAreaProvider:'SafeAreaProvider',SafeAreaView:'SafeAreaView'},
    '@expo/vector-icons':{Ionicons:'Icon'},'../utils/subscriptionOffer':offerModule,
    '../services/playBilling':{createPlayBilling:({onState,onNotice})=>({start:async()=>onState({loading:false,ready:false,message:'상품 준비 중'}),buy:async()=>{},restore:async()=>{restores++;onNotice({title:'구매 복원',text:'구독 내역을 확인했어요'});},dispose(){}})},
    '../utils/screenBack':{useScreenBackHandler:handler=>{back=handler;}},
  },{onClose:()=>closes++});
  const allText=()=>screen.nodes().filter(node=>node.type==='Text').flatMap(node=>node.props.children).filter(value=>typeof value==='string'||typeof value==='number').join(' ');
  screen.render();
  assert.match(allText(),/2,900/);assert.match(allText(),/매월 자동 갱신/);assert.match(allText(),/Google Play에서 언제든 해지/);
  const buttonWithText=text=>screen.nodes().find(node=>node.type==='TouchableOpacity'&&node.props.children.some(child=>child?.props?.children?.includes(text)));
  assert.equal(buttonWithText('지금은 둘러보기'),undefined);
  assert.equal(screen.one('Modal').props.visible,false);
  assert.equal(buttonWithText('구독 준비 중').props.disabled,true);
  assert.equal(buttonWithText('7일 무료체험 시작하기'),undefined,'ineligible/unavailable offers must not advertise a trial');
  buttonWithText('구매 복원').props.onPress();screen.render();assert.equal(restores,1);assert.match(allText(),/구독 내역을 확인했어요/);
  screen.one('Modal').props.onRequestClose();screen.render();assert.equal(screen.one('Modal').props.visible,false);
  buttonWithText('구독 안내').props.onPress();
  screen.render();assert.equal(screen.one('Modal').props.visible,true);
  back();screen.render();assert.equal(screen.one('Modal').props.visible,false);assert.equal(closes,0);
  back();assert.equal(closes,1);screen.cleanup();
  let finishes=0,backScripts=[];
  const guide=hooks('components/OnboardingGuide.js',{
    'react-native-safe-area-context':{SafeAreaProvider:'SafeAreaProvider',SafeAreaView:'SafeAreaView'},
    '../components/MeteredMapWebView':{WebView:'WebView'},'./onboarding/document':{createGuideDocument:reduced=>`guide-motion-${reduced}`},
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
  console.log('Onboarding and subscription flow passed: intro before auth, login before offer, no map flash, notice-only dismissal, migration, replay, account isolation, safe storage failures and guide controls.');
})().catch(error=>{console.error(error);process.exitCode=1;});
