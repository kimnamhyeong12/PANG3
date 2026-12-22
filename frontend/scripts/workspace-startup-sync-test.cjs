const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const parser=require('../node_modules/@babel/parser');
const source=fs.readFileSync(path.resolve(__dirname,'../App.js'),'utf8');
const ast=parser.parse(source,{sourceType:'module',plugins:['jsx']});
let effect;
function visit(node){
  if(!node||typeof node!=='object')return;
  if(node.type==='CallExpression'&&node.callee?.name==='useEffect'){
    const fn=node.arguments[0];
    if(fn&&source.slice(fn.start,fn.end).includes('handlers.refreshAvailableGroups().then(groups =>'))effect={fn,dependencies:node.arguments[1]};
  }
  for(const [key,value]of Object.entries(node))if(key!=='loc'){
    if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);
  }
}
visit(ast);assert.ok(effect,'real workspace live sync effect must be found');
function run(workspaceReady){
  let listener,started=0,selected=[],updated=[],resolveGroups;
  const groupPromise=new Promise(resolve=>{resolveGroups=resolve});
  const liveSync={subscribe(fn){listener=fn;return()=>{}},start(){started++},stop(){},pause(){},resume(){}};
  const user={userId:101};
  const syncHandlers={current:{activeGroup:workspaceReady?{groupId:42}:null,user,
    refreshAvailableGroups:()=>groupPromise,selectActiveGroup:group=>selected.push(group),refreshCurrentWorkspace(){}}};
  const values={user,workspaceReady,liveSync,syncHandlers,groupApi:async()=>user,setUser(){},setActiveGroup:value=>updated.push(value),setRouteLocations(){},setTeamLocations(){},isPersonalGroup:group=>group.personalWorkspace,exitConfirmation:{current:{reset(){}}},setCalendarDayKey(){},getLocalDateKey:()=> '2026-12-22',AppState:{currentState:'active',addEventListener:()=>({remove(){}})}};
  const cleanup=new Function(...Object.keys(values),`return (${source.slice(effect.fn.start,effect.fn.end)})();`)(...Object.values(values));
  return {get listener(){return listener},get started(){return started},selected,updated,cleanup,resolveGroups};
}
(async()=>{
  const pending=run(false);assert.equal(pending.started,0,'live sync must wait until the saved workspace is restored');assert.equal(pending.listener,undefined,'a startup resync must not overwrite saved selection with personal');
  assert(effect.dependencies.elements.some(node=>node.name==='workspaceReady'),'effect must subscribe once workspace restoration completes');
  const ready=run(true);assert.equal(ready.started,1);ready.listener({topics:['groups']});ready.resolveGroups([{groupId:1,personalWorkspace:true},{groupId:42}]);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(ready.selected,[]);assert.equal(ready.updated.length,1);ready.cleanup();
  const stale=run(true);stale.listener({topics:['resync']});stale.cleanup();stale.resolveGroups([{groupId:1,personalWorkspace:true}]);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(stale.selected,[],'an old subscription cannot change workspace after cleanup');
  console.log('Workspace startup sync checks passed: restoration gate, saved group retained, late resync ignored.');
})().catch(error=>{console.error(error);process.exitCode=1});
