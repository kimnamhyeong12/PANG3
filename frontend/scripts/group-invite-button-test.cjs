const assert=require('node:assert/strict'),path=require('node:path'),babel=require('../node_modules/@babel/core');
const style=require('./native-style-fixture.cjs');
const compile=file=>babel.transformFileSync(path.resolve(__dirname,'..',file),{configFile:false,babelrc:false,plugins:[
  [require.resolve('../node_modules/@babel/plugin-transform-react-jsx'),{runtime:'classic'}],require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs'),
]}).code;
let cursor=0;const slots=[],apiCalls=[],shares=[];
const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:initial=>{const i=cursor++;slots[i]??={value:initial};return [slots[i].value,value=>{slots[i].value=value;}];},useRef:initial=>slots[cursor++]??={current:initial}};
function load(file,deps){const module={exports:{}};new Function('require','module','exports',compile(file))(name=>{assert.ok(name in deps,name);return deps[name];},module,module.exports);return module.exports;}
const native={StyleSheet:style,Share:{share:async value=>shares.push(value)},Text:'Text',TouchableOpacity:'Button',View:'View'};
const design={colors:{},shadow:{}};
const {CardTitle}=load('components/ui.js',{react,'react-native':native,'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0})},'@expo/vector-icons':{Ionicons:'Icon'},'../constants/design':design,'../utils/screenBack':{useBackSwipe:()=>({})}});
const Invite=load('components/GroupInviteLinkButton.js',{react,'react-native':native,'@expo/vector-icons':{Ionicons:'Icon'},'./ui':{SecondaryButton:'SecondaryButton'},'../utils/groupApi':{groupApi:async(path,options)=>{apiCalls.push({path,options});return {url:'https://pinwork.co.kr/join/test-link',expiresAt:new Date(Date.now()+3600000).toISOString()};}},'./CustomAlert':{showAlert:()=>assert.fail('unexpected share failure')},'../constants/design':design}).default;
(async()=>{
  const ref={current:null};const props={compact:true,buttonRef:ref,groupId:17,groupName:'테스트 그룹'};
  const render=()=>{cursor=0;return Invite(props);};
  let button=render();assert.equal(button.type,'Button');assert.equal(button.props.ref,ref);
  assert.equal(button.props.accessibilityLabel,'초대링크');
  const row=CardTitle({icon:'people-outline',title:'팀원 관리',suffix:'(1명)',action:button});
  assert.equal(row.props.children.at(-1),button,'invite control must be inside the same heading row');
  assert.equal(button.props.style.marginTop,undefined,'compact control has no below-heading offset');
  await Promise.all([button.props.onPress(),button.props.onPress()]);assert.equal(apiCalls.length,1);assert.equal(shares.length,1);
  button=render();await button.props.onPress();assert.equal(apiCalls.length,1,'unexpired link must be reused');assert.equal(shares.length,2);
  assert.equal(apiCalls[0].path,'/api/groups/17/invite-links');assert.ok(shares[0].message.includes('테스트 그룹'));
  console.log('PASS: invite button shares the heading row, preserves its guide anchor, prevents duplicate requests and reuses valid links');
})().catch(error=>{console.error(error);process.exitCode=1;});
