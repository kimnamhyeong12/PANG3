const assert=require('node:assert/strict'),path=require('node:path');
const babel=require('../node_modules/@babel/core');
const nativeStyleSheet=require('./native-style-fixture.cjs');
const compile=file=>babel.transformFileSync(path.resolve(__dirname,'..',file),{configFile:false,babelrc:false,plugins:[
  [require.resolve('../node_modules/@babel/plugin-transform-react-jsx'),{runtime:'classic'}],
  require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs'),
]}).code;
function load(file,deps={},globals={}){
  const module={exports:{}};
  new Function('require','module','exports',...Object.keys(globals),compile(file))(name=>{assert.ok(name in deps,`Missing ${name}`);return deps[name];},module,module.exports,...Object.values(globals));
  return module.exports;
}
const layoutModule=load('utils/featureGuideLayout.js');
const {featureGuideLayout}=layoutModule;
for(const [width,height,target] of [
  [320,568,{x:240,y:470,width:58,height:58}],
  [360,720,{x:290,y:30,width:44,height:44}],
  [412,820,{x:20,y:100,width:100,height:36}],
  [360,720,{x:0,y:620,width:360,height:76}],
  [800,360,{x:0,y:270,width:800,height:76}],
]){
  const layout=featureGuideLayout({width,height,target});assert.ok(layout);
  assert.ok(layout.cardLeft>=16&&layout.cardLeft+layout.cardWidth<=width-16);
  assert.ok(layout.cardTop>=16&&layout.cardTop+Math.min(230,layout.maxHeight)<=height-16);
  assert.ok(layout.cardTop+Math.min(230,layout.maxHeight)<=target.y-17||layout.cardTop>=target.y+target.height+17,'card must not cover target');
  assert.ok(layout.hole.x>=0&&layout.hole.x+layout.hole.width<=width);
}
assert.equal(featureGuideLayout({width:360,height:720,target:{x:10,y:-20,width:40,height:40}}),null);
assert.equal(featureGuideLayout({width:360,height:720,target:{x:10,y:100,width:0,height:40}}),null);
assert.equal(featureGuideLayout({width:360,height:720,target:{x:NaN,y:100,width:40,height:40}}),null);
const saved=new Map(),writes=[];
const storage={getItem:async key=>saved.get(key),setItem:async(key,value)=>{writes.push(key);saved.set(key,value);}};
const guideState=load('utils/featureGuideState.js',{'@react-native-async-storage/async-storage':storage});
function guide(props){
  const slots=[],timers=new Map();let cursor=0,effects=[],tree,back,serial=0;
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
  const react={
    useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,value=>{slots[i].value=typeof value==='function'?value(slots[i].value):value;}];},
    useRef(initial){return slots[cursor++]??={current:initial};},
    useCallback(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps))slots[i]={value:fn,deps};return slots[i].value;},
    useEffect(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps)){const old=slots[i];slots[i]={deps};effects.push(()=>{old?.cleanup?.();slots[i].cleanup=fn();});}},
    createElement(type,props,...children){return {type,props:{...props,children}};},
  };
  const component=load('components/FeatureGuide.js',{
    react,'react-native':{...Object.fromEntries(['ScrollView','Text','TouchableOpacity','View'].map(name=>[name,name])),StyleSheet:nativeStyleSheet,useWindowDimensions:()=>({width:360,height:720})},
    'react-native-svg':{__esModule:true,default:'Svg',Defs:'Defs',Mask:'Mask',Rect:'Rect'},'../constants/design':{colors:{}},
    '../utils/screenBack':{useScreenBackHandler:(fn,enabled)=>{back=enabled?fn:null;}},
    '../utils/featureGuideState':guideState,'../utils/featureGuideLayout':layoutModule,
  },{setInterval:fn=>{const id=++serial;timers.set(id,fn);return id;},clearInterval:id=>timers.delete(id)}).default;
  function nodes(n){if(!arguments.length)n=tree;return !n||typeof n!=='object'?[]:[n,...(n.props?.children||[]).flat(Infinity).flatMap(child=>nodes(child))];}
  function render(){cursor=0;tree=component(props);for(const node of nodes())if(node.type==='View'&&node.props.ref){const style=node.props.style;const full=style.position==='absolute'&&['left','right','top','bottom'].every(edge=>style[edge]===0);node.props.ref.current={measureInWindow:fn=>fn(0,24,360,full?720:0)};}const pending=effects;effects=[];pending.forEach(fn=>fn());}
  const tick=()=>{for(const fn of [...timers.values()])fn();render();};
  const cleanup=()=>slots.forEach(slot=>slot?.cleanup?.());render();
  return {render,tick,nodes,cleanup,back:()=>back?.(),timerCount:()=>timers.size};
}
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
(async()=>{
  let actions=0;
  const target={current:{measureInWindow:fn=>fn(280,600,58,58)}};
  const props={id:'map-add',userId:1,visible:true,targetRef:target,title:'방문지 추가',description:'새 방문지를 추가하세요',onTargetPress:()=>actions++};
  const first=guide(props);await settle();first.render();first.tick();
  assert.ok(first.nodes().some(n=>n.type==='Svg'));assert.equal(first.timerCount(),0,'stop polling once target is visible');
  const text=first.nodes().filter(n=>n.type==='Text').flatMap(n=>n.props.children).join(' ');assert.ok(text.includes('확인'));assert.ok(!text.includes('건너뛰기'));assert.equal(actions,0);
  const targetButton=first.nodes().find(n=>n.type==='TouchableOpacity'&&n.props.accessibilityLabel==='방문지 추가');assert.ok(targetButton);
  targetButton.props.onPress();targetButton.props.onPress();first.render();assert.equal(actions,1);assert.equal(first.nodes().length,0);assert.equal(writes.length,1);first.cleanup();
  const second=guide(props);await settle();second.render();assert.equal(second.nodes().length,0,'acknowledged feature must stay hidden on revisit');second.cleanup();
  assert.notEqual(guideState.featureGuideKey('map-add',1),guideState.featureGuideKey('map-add',2));
  const hiddenProps={...props,id:'hidden',visible:true};const hidden=guide(hiddenProps);hiddenProps.visible=false;hidden.render();await settle();hidden.render();assert.equal(hidden.nodes().length,0,'stale storage reads cannot reopen hidden screens');hidden.cleanup();
  let targetY=1000;
  const photoProps={id:'photo-edit-tools',userId:1,visible:true,targetRef:{current:{measureInWindow:fn=>fn(0,targetY,360,76)}},title:'사진 편집 도구',description:'자르기\n펜\n회전'};
  const photo=guide(photoProps);await settle();photo.render();photo.tick();assert.ok(!photo.nodes().some(n=>n.type==='Svg'));assert.ok(photo.timerCount()>0,'wait until scrolled target appears');
  targetY=644;photo.tick();assert.ok(photo.nodes().some(n=>n.type==='Svg'));assert.equal(photo.nodes().filter(n=>n.type==='TouchableOpacity').length,1,'all tools share one explanation and one confirmation');
  const hole=photo.nodes().find(n=>n.type==='Rect'&&n.props.fill==='black');assert.equal(hole.props.width,360);assert.equal(hole.props.height,88);
  assert.equal(photo.back(),true);photo.render();assert.equal(photo.nodes().length,0);photo.cleanup();
  const unavailable=load('utils/featureGuideState.js',{'@react-native-async-storage/async-storage':{getItem:async()=>{throw Error('offline');},setItem:async()=>{throw Error('full');}}});
  assert.equal(await unavailable.hasSeenFeatureGuide('test'),false);await unavailable.completeFeatureGuide('test');assert.equal(await unavailable.hasSeenFeatureGuide('test'),true);
  console.log('Feature guide checks passed: target geometry, first use, per-user persistence, target action once, no skip, stale/hidden screens, offscreen anchors, three tools in one box, back acknowledgement and storage failures.');
})().catch(error=>{console.error(error);process.exitCode=1;});
