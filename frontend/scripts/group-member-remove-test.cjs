const assert=require('node:assert/strict'),babel=require('../node_modules/@babel/core');
const slots=[];let cursor=0,actions,calls=[],release,removed=0,failed=false;
const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useRef:initial=>slots[cursor++]??={current:initial},useState:initial=>{const i=cursor++;slots[i]??={value:initial};return [slots[i].value,v=>slots[i].value=v];}};
const deps={react,'react-native':{Text:'Text',TouchableOpacity:'Button'},'../constants/design':{colors:{}},'./CustomAlert':{showAlert:(title,message,next)=>{if(next)actions=next;}},'../utils/groupApi':{groupApi:async(path,options)=>{calls.push({path,options});await new Promise(r=>release=r);if(failed)throw Error('failure');}}};
const m={exports:{}};const code=babel.transformFileSync(require.resolve('../components/GroupMemberRemoveButton.js'),{configFile:false,babelrc:false,plugins:[[require.resolve('../node_modules/@babel/plugin-transform-react-jsx'),{runtime:'classic'}],require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]}).code;
new Function('require','module','exports',code)(n=>deps[n],m,m.exports);
const props={group:{groupId:7,role:'LEADER'},user:{userId:1},member:{userId:2,name:'팀원',role:'MEMBER'},onRemoved:()=>removed++};
const render=extra=>{cursor=0;return m.exports.default({...props,...extra});};
(async()=>{
 assert.equal(render({group:{...props.group,role:'MEMBER'}}),null);assert.equal(render({member:{...props.member,userId:1}}),null);assert.equal(render({member:{...props.member,role:'LEADER'}}),null);
 let button=render();button.props.onPress();assert.equal(calls.length,0,'confirmation must precede request');
 const remove=actions.find(a=>a.text==='팀원 제외').onPress;const one=remove(),two=remove();assert.equal(calls.length,1);assert.equal(calls[0].path,'/api/groups/7/members/2');assert.equal(JSON.parse(calls[0].options.body).userId,1);release();await Promise.all([one,two]);assert.equal(removed,1);
 failed=true;button=render();button.props.onPress();const retry=actions.find(a=>a.text==='팀원 제외').onPress();release();await retry;assert.equal(removed,1,'failed removal must not change list');
 console.log('PASS: leader-only removal, self/leader exclusion, confirmation, duplicate lock, failed removal');
})().catch(e=>{console.error(e);process.exitCode=1;});
