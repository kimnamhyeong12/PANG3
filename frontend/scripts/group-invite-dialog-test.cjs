const assert=require('node:assert/strict'),babel=require('../node_modules/@babel/core');
function fixture({alreadyMember=false,expired=false}={}) {
  const slots=[],effects=[],calls=[],joins=[];let cursor=0,tree,release;
  const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),
    useState(initial){const i=cursor++;slots[i]??={value:initial};return [slots[i].value,v=>{slots[i].value=typeof v==='function'?v(slots[i].value):v;}];},
    useRef(initial){return slots[cursor++]??={current:initial};},
    useEffect(fn,deps){const i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i].deps[j])){slots[i]?.cleanup?.();slots[i]={deps};effects.push(()=>{slots[i].cleanup=fn();});}}};
  const preview={groupId:7,groupName:'초대 테스트팀',alreadyMember};
  const deps={react,'react-native':Object.fromEntries(['ActivityIndicator','Modal','ScrollView','Text','View'].map(k=>[k,k])),
    '@expo/vector-icons':{Ionicons:'Icon'},'react-native-safe-area-context':{SafeAreaProvider:'Provider',SafeAreaView:'SafeArea'},
    './ui':{PrimaryButton:'Primary',SecondaryButton:'Secondary',ScreenHeader:'Header'},'../constants/design':{colors:{}},
    '../utils/groupApi':{groupApi:async(path,options)=>{calls.push({path,options});if(expired)throw new Error('만료된 초대 링크입니다.');if(options?.method==='POST')await new Promise(r=>release=r);return preview;}}};
  const module={exports:{}};const code=babel.transformFileSync(require.resolve('../components/GroupInviteDialog.js'),{configFile:false,babelrc:false,plugins:[[require.resolve('../node_modules/@babel/plugin-transform-react-jsx'),{runtime:'classic'}],require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]}).code;
  new Function('require','module','exports',code)(name=>{assert.ok(name in deps,name);return deps[name];},module,module.exports);
  const walk=n=>!n||typeof n!=='object'?[]:[n,...(n.props?.children||[]).flat(Infinity).flatMap(walk)];
  const render=()=>{cursor=0;tree=module.exports.default({token:'a'.repeat(43),user:{userId:1},onClose:()=>{},onJoined:async r=>joins.push(r)});effects.splice(0).forEach(fn=>fn());return walk(tree);};
  return {render,calls,joins,release:()=>release(),preview};
}
(async()=>{
  const app=fixture();app.render();await new Promise(setImmediate);let nodes=app.render();const button=nodes.find(n=>n.type==='Primary');assert.equal(button.props.title,'참여하기');
  const first=button.props.onPress(),second=button.props.onPress();assert.equal(app.calls.filter(c=>c.options?.method==='POST').length,1);app.release();await Promise.all([first,second]);assert.deepEqual(app.joins,[app.preview]);
  const member=fixture({alreadyMember:true});member.render();await new Promise(setImmediate);nodes=member.render();await nodes.find(n=>n.type==='Primary').props.onPress();assert.equal(member.calls.length,1);assert.equal(member.joins.length,1);
  const expired=fixture({expired:true});expired.render();await new Promise(setImmediate);nodes=expired.render();assert.ok(nodes.some(n=>n.props.accessibilityRole==='alert'));assert.ok(!nodes.some(n=>n.type==='Primary'));
  console.log('PASS: native invitation joins once, forwards group, handles existing member and expired link');
})().catch(e=>{console.error(e);process.exitCode=1;});
