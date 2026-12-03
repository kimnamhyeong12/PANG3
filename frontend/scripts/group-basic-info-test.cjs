const assert=require('node:assert/strict'),babel=require('../node_modules/@babel/core');
const compile=file=>babel.transformFileSync(require.resolve(file),{configFile:false,babelrc:false,plugins:[[require.resolve('../node_modules/@babel/plugin-transform-react-jsx'),{runtime:'classic'}],require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]}).code;
function load(file,deps){const m={exports:{}};new Function('require','module','exports',compile(file))(name=>{assert.ok(name in deps,name);return deps[name];},m,m.exports);return m.exports;}
const walk=n=>!n||typeof n!=='object'?[]:[n,...(n.props?.children||[]).flat(Infinity).flatMap(walk)];
function fixture(role='LEADER',fail=false){
 const slots=[],calls=[],saved=[];let cursor=0,release;
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),
  useState(initial){const i=cursor++;slots[i]??={value:initial};return [slots[i].value,v=>{slots[i].value=typeof v==='function'?v(slots[i].value):v;}];},useRef(initial){return slots[cursor++]??={current:initial};}};
 const region={parseWorkRegion:(sido,sigungu)=>({sido:sido||'',sigungu:sigungu||'',gu:''}),serializeWorkRegion:r=>r.sigungu,isOptionalWorkRegionValid:r=>!r.sido&&!r.sigungu||!!(r.sido&&r.sigungu)};
 const Component=load('../components/GroupBasicInfo.js',{react,'react-native':{KeyboardAvoidingView:'Keyboard',Modal:'Modal',Platform:{OS:'android'},ScrollView:'Scroll',Text:'Text',TextInput:'Input',View:'View'},
  './ui':{CardTitle:'CardTitle',PrimaryButton:'Primary',ScreenHeader:'Header'},'./WorkRegionField':'Region','../utils/workRegion':region,'../constants/design':{colors:{}},
  '../utils/groupApi':{groupApi:async(path,options)=>{calls.push({path,body:JSON.parse(options.body)});await new Promise(r=>release=r);if(fail)throw Error('저장 실패');return {groupId:7,groupName:'새 이름',regionSido:'부산광역시',regionSigungu:'남구'};}}}).default;
 return {calls,saved,release:()=>release(),render:()=>{cursor=0;return walk(Component({group:{groupId:7,groupName:'원래 이름',role,regionSido:'부산광역시',regionSigungu:'사하구'},user:{userId:1},onSaved:v=>saved.push(v)}));}};
}
(async()=>{
 const member=fixture('MEMBER');assert.equal(member.render().find(n=>n.type==='CardTitle').props.actionLabel,undefined);
 const app=fixture();let nodes=app.render();nodes.find(n=>n.type==='CardTitle').props.onAction();nodes=app.render();assert.equal(nodes.find(n=>n.type==='Modal').props.visible,true);
 nodes.find(n=>n.type==='Input').props.onChangeText('  새 이름  ');nodes.find(n=>n.type==='Region').props.onChange({sido:'부산광역시',sigungu:'남구',gu:''});nodes=app.render();
 const save=nodes.find(n=>n.type==='Primary').props.onPress;const first=save(),second=save();assert.equal(app.calls.length,1);assert.equal(app.calls[0].body.name,'새 이름');assert.equal(app.calls[0].body.regionSigungu,'남구');
 app.release();await Promise.all([first,second]);assert.equal(app.saved.length,1);assert.equal(app.render().find(n=>n.type==='Modal').props.visible,false);
 const failed=fixture('LEADER',true);nodes=failed.render();nodes.find(n=>n.type==='CardTitle').props.onAction();nodes=failed.render();const posting=nodes.find(n=>n.type==='Primary').props.onPress();failed.release();await posting;
 nodes=failed.render();assert.equal(nodes.find(n=>n.type==='Modal').props.visible,true);assert.ok(nodes.some(n=>n.props.accessibilityRole==='alert'));assert.equal(failed.saved.length,0);
 console.log('PASS: native basic info edit, leader visibility, combined payload, duplicate guard, error preserves editor');
})().catch(e=>{console.error(e);process.exitCode=1;});
