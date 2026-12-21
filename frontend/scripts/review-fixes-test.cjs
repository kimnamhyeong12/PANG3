const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const parser=require('../node_modules/@babel/parser'),traverse=require('../node_modules/@babel/traverse').default;
const generate=require('../node_modules/@babel/generator').default;
function expression(file,name){
  const ast=parser.parse(fs.readFileSync(file,'utf8'),{sourceType:'module',plugins:['jsx']});let code;
  traverse(ast,{VariableDeclarator(p){if(p.node.id.name===name)code=generate(p.node.init.callee?.name==='useCallback'?p.node.init.arguments[0]:p.node.init).code;}});
  assert.ok(code,name);return {ast,code};
}
(async()=>{
  const root=require('node:path').resolve(__dirname,'../..');
  const app=expression(root+'/frontend/App.js','addWorkToMap');
  assert(app.ast.program.body.some(node=>node.type==='ImportDeclaration'&&node.source.value==='./utils/api'&&node.specifiers.some(s=>s.local.name==='API_BASE_URL')));
  let scheduled=0,reloaded=0;
  const add=vm.runInNewContext('('+app.code+')',{
    API_BASE_URL:'https://fixture.invalid',planBusyRef:{current:false},workspaceCacheKey:()=> 'fixture',
    workPlanRef:{current:{key:'fixture',rows:[],choices:{}}},currentRouteRef:{current:{locations:[]}},
    fetch:async(url,options)=>{assert.equal(url,'https://fixture.invalid/api/locations/schedule');assert.deepEqual(JSON.parse(options.body),{taskIds:[11]});scheduled++;return {ok:true,json:async()=>[{taskId:11}]};},
    loadWorkspaceLocations:async()=>{reloaded++;},assignmentKey:row=>String(row.taskId),calendarDayKey:'2026-12-02',
    AsyncStorage:{setItem:async()=>{}},showAlert:()=>assert.fail('unexpected failure')
  });
  assert.equal(await add([{taskId:11,status:'pending'}]),true);assert.equal(scheduled,1);assert.equal(reloaded,1);
  const group=expression(root+'/web/src/context/GroupContext.jsx','reload');
  const {chooseWorkspace,readWorkspace,saveWorkspace}=await import(require('node:url').pathToFileURL(root+'/web/src/utils/workspaceSelection.js'));
  const stored=new Map();let selected;
  const pending=[];let groups;
  const scope={user:{userId:1},accountRef:{current:1},requestRef:{current:0},loadedOnceRef:{current:false},
    chooseWorkspace,readWorkspace,saveWorkspace,
    localStorage:{getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)},
    setGroupIdState:value=>selected=value,
    api:{get:path=>new Promise(resolve=>pending.push({path,resolve}))},setLoading(){},setError(){},setLoaded(){},
    setGroups:value=>groups=value,errorMessage:e=>e.message,console};
  const reload=vm.runInNewContext('('+group.code+')',scope);
  const old=reload();scope.user={userId:2};scope.accountRef.current=2;const current=reload();
  pending[1].resolve([{groupId:22}]);await current;pending[0].resolve([{groupId:11}]);await old;
  assert.equal(groups[0].groupId,22,'old account response must not replace current groups');
  assert.equal(selected,22);
  assert.equal(stored.get('pang3.groupId.2'),'22');
  assert.equal(stored.has('pang3.groupId.1'),false,'stale response must not persist a workspace');
  console.log('PASS: actual app pending-work handler schedules successfully; stale web account response is ignored');
})().catch(error=>{console.error(error);process.exitCode=1;});
