const assert = require('node:assert/strict');
const path = require('node:path');
const babel = require('../node_modules/@babel/core');
const code = babel.transformFileSync(path.resolve(__dirname, '../screens/SettingsScreen.js'), {
  configFile:false, babelrc:false, plugins:[
    [require.resolve('../node_modules/@babel/plugin-transform-react-jsx'), {runtime:'classic'}],
    require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs'),
  ],
}).code;
let cursor=0, slots=[], effects=[], requests=0, writes=[], notices=[], permission={success:false,status:'denied',canAskAgain:false};
const react={
  useState(initial){const index=cursor++;if(!slots[index])slots[index]={value:initial};return [slots[index].value,value=>{slots[index].value=value}];},
  useEffect(fn){const index=cursor++;if(!slots[index]){slots[index]={};effects.push(fn)}},
  createElement(type,props,...children){return {type,props:{...props,children}}},
};
const dependencies={
  react,
  'react-native':{...Object.fromEntries(['KeyboardAvoidingView','Modal','ScrollView','Switch','Text','TextInput','TouchableOpacity','View'].map(name=>[name,name])),Platform:{OS:'android'},Linking:{openSettings(){}},StyleSheet:require('./native-style-fixture.cjs')},
  '@expo/vector-icons':{Ionicons:'Icon'},'react-native-safe-area-context':{SafeAreaProvider:'Safe',SafeAreaView:'SafeView'},
  '../utils/accountIdentity':{visibleLoginId:value=>value},'../utils/useLiveRevision':{default:()=>0,__esModule:true},
  '../components/ui':{ScreenHeader:'Header',PrimaryButton:'Button'},'../components/CustomAlert':{showAlert:(...args)=>notices.push(args)},
  '../utils/auth':{apiFetch:()=>{throw Error('Unexpected request')}},'../utils/api':{API_BASE_URL:'https://example.invalid'},
  '../constants/design':{colors:{}},'../utils/screenBack':{useScreenBackHandler(){}},'../utils/workRegion':{},
  '../services/notificationService':{
    checkNotificationPermission:async()=>false,getTaskNotificationPreference:async()=>true,
    requestNotificationPermission:async()=>{requests++;if(permission instanceof Error)throw permission;return permission},
    setTaskNotificationPreference:async(...args)=>writes.push(args),
  },
};
for(const name of ['SupportInquiryPanel','CustomerSupportContent','AppInfoContent','AccountManagementScreen','SocialAuthButtons'])dependencies[name==='AccountManagementScreen'?`./${name}`:`../components/${name}`]={default:name,__esModule:true};
const moduleUnderTest={exports:{}};
new Function('require','module','exports',code)(name=>{assert.ok(name in dependencies,`Missing dependency ${name}`);return dependencies[name]},moduleUnderTest,moduleUnderTest.exports);
const props={user:{userId:123,loginId:'test',name:'Test'}};
const nodes=node=>!node||typeof node!=='object'?[]:[node,...(node.props?.children||[]).flat(Infinity).flatMap(nodes)];
function render(){cursor=0;const tree=moduleUnderTest.exports.default(props);const pending=effects;effects=[];pending.forEach(fn=>fn());return nodes(tree).find(node=>node.type==='Switch')}
(async()=>{
  render();await new Promise(resolve=>setImmediate(resolve));let toggle=render();assert.equal(toggle.props.value,false);
  await toggle.props.onValueChange(true);toggle=render();
  assert.deepEqual(writes,[],'denied permission must not persist an enabled preference');assert.equal(toggle.props.value,false);assert.equal(toggle.props.disabled,false);assert.equal(notices.at(-1)[0],'알림 권한');
  permission={success:false,status:'error',canAskAgain:false};await toggle.props.onValueChange(true);toggle=render();assert.deepEqual(writes,[]);assert.equal(toggle.props.value,false);
  permission={success:true,status:'granted',canAskAgain:true};await toggle.props.onValueChange(true);toggle=render();assert.deepEqual(writes,[[123,true]]);assert.equal(toggle.props.value,true);
  const before=requests;await toggle.props.onValueChange(false);toggle=render();assert.equal(requests,before,'turning off must not request permission');assert.deepEqual(writes,[[123,true],[123,false]]);assert.equal(toggle.props.value,false);
  permission=Error('native error');await toggle.props.onValueChange(true);toggle=render();assert.equal(toggle.props.disabled,false);assert.equal(toggle.props.value,false);assert.equal(writes.length,2);assert.equal(notices.at(-1)[0],'알림 설정 실패');
  console.log('Settings notification permission checks passed: denied/error never enables, granted persists, off skips permission, busy resets.');
})().catch(error=>{console.error(error);process.exitCode=1});
