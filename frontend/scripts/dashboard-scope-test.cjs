const assert=require('node:assert/strict'),babel=require('../node_modules/@babel/core');
const compile=file=>babel.transformFileSync(require.resolve(file),{configFile:false,babelrc:false,plugins:[[require.resolve('../node_modules/@babel/plugin-transform-react-jsx'),{runtime:'classic'}],require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]}).code;
function load(file,deps={},react){const m={exports:{}};new Function('React','require','module','exports',compile(file))(react,n=>{assert.ok(n in deps,n);return deps[n];},m,m.exports);return m.exports;}
const scope=load('../utils/dashboardScope.js');assert.equal(scope.dashboardTasksPath(1,7),'/api/locations/group/7?userId=1');assert.equal(scope.dashboardTasksPath(1,null),null);
const slots=[],effects=[],requests=[];let cursor=0;
const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),
 useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,v=>slots[i].value=typeof v==='function'?v(slots[i].value):v];},
 useRef(initial){return slots[cursor++]??={current:initial};},useMemo(fn,deps){const i=cursor++;if(!same(slots[i]?.deps,deps))slots[i]={deps,value:fn()};return slots[i].value;},useCallback(fn,deps){return this.useMemo(()=>fn,deps);},
 useEffect(fn,deps){const i=cursor++;if(!same(slots[i]?.deps,deps)){slots[i]?.cleanup?.();slots[i]={deps};effects.push(()=>slots[i].cleanup=fn());}}};
// Hooks are imported as unbound functions.
react.useCallback=(fn,deps)=>react.useMemo(()=>fn,deps);
const design=load('../constants/design.js');
const dashboard=load('../screens/DashboardScreen.js',{react,'../utils/useLiveRevision':()=>0,'../utils/auth':{apiFetch:()=>assert.fail('fixture has an administrative area')},
 'react-native':{ActivityIndicator:'Loading',ScrollView:'Scroll',StyleSheet:require('./native-style-fixture.cjs'),Text:'Text',TouchableOpacity:'Button',View:'View'},
 '@expo/vector-icons':{Ionicons:'Icon'},'../components/ui':{ScreenHeader:'Header'},'../constants/design':design,'../utils/dashboardScope':scope,
 '../utils/groupApi':{groupApi:path=>new Promise(resolve=>requests.push({path,resolve}))}},react);
const render=groupId=>{cursor=0;dashboard.default({embedded:true,user:{userId:1},group:groupId?{groupId}:null});effects.splice(0).forEach(fn=>fn());};
(async()=>{
 render(7);render(8);assert.deepEqual(requests.map(r=>r.path),['/api/locations/group/7?userId=1','/api/locations/group/8?userId=1']);
 requests[1].resolve([{id:8,status:'working',adminDong:'테스트동'}]);await new Promise(setImmediate);
 requests[0].resolve([{id:7,status:'complete',adminDong:'다른동'}]);await new Promise(setImmediate);
 assert.deepEqual(slots[1].value.map(r=>r.id),[8],'old group response must not replace current workspace');
 render(null);assert.equal(requests.length,2);assert.deepEqual(slots[1].value,[]);
 const totals=dashboard.buildAnalytics([{id:1,status:'pending'},{id:2,status:'working'},{id:3,status:'complete'}]).totals;
 assert.equal(totals.count,3);assert.equal(totals.pending,1);assert.equal(totals.working,1);assert.equal(totals.complete,1);
 console.log('PASS: selected workspace API, no unscoped fallback, switch race and matching status totals');
})().catch(e=>{console.error(e);process.exitCode=1;});
