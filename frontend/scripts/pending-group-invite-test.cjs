const assert = require('node:assert/strict');
const babel = require('../node_modules/@babel/core');
function load(file, deps={}) {
  const m={exports:{}};
  const code=babel.transformFileSync(require.resolve(file),{configFile:false,babelrc:false,plugins:[require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]}).code;
  new Function('require','module','exports',code)(name=>deps[name],m,m.exports);return m.exports;
}
const links=load('../utils/groupInviteLinks.js');
const {pendingGroupInvite}=load('../utils/pendingGroupInvite.js',{'./groupInviteLinks':links});
const a='a'.repeat(43),b='b'.repeat(43),url=t=>`https://pinwork.co.kr/join/${t}`;
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function fixture(saved=null, read=async()=>null) {
  let value=saved,ack=0;const changes=[];
  const storage={getItem:async()=>value,setItem:async(k,v)=>{value=v;},removeItem:async()=>{value=null;}};
  const pending=pendingGroupInvite({storage,onChange:t=>changes.push(t),readInstallToken:read,acknowledgeInstallToken:async()=>{ack++;}});
  return {pending,changes,storage,get value(){return value;},get ack(){return ack;}};
}
(async()=>{
  const initial=fixture();await initial.pending.restore(Promise.resolve(url(a)));assert.equal(initial.value,a);
  const restarted=fixture(initial.value);await restarted.pending.restore(Promise.resolve(null));assert.deepEqual(restarted.changes,[a]);
  await restarted.pending.clear(a);assert.equal(restarted.value,null);assert.equal(restarted.ack,1);
  const install=fixture(null,async()=>a);await install.pending.restore(Promise.resolve(null));assert.equal(install.value,a);assert.equal(install.ack,1);
  const gate=deferred(),race=fixture();const restoring=race.pending.restore(gate.promise);race.pending.receive(url(b));gate.resolve(url(a));await restoring;await new Promise(setImmediate);assert.equal(race.value,b);
  assert.equal(await race.pending.clear(a),false);assert.equal(race.value,b);
  const referrer=deferred(),late=fixture(null,()=>referrer.promise);const reading=late.pending.restore(Promise.resolve(null));await new Promise(setImmediate);late.pending.receive(url(b));referrer.resolve(a);await reading;await new Promise(setImmediate);assert.equal(late.value,b);
  const bad=fixture('bad',async()=> 'invalid');await bad.pending.restore(Promise.resolve(null));assert.deepEqual(bad.changes,[]);
  const stopped=fixture(a);stopped.pending.dispose();await stopped.pending.restore(Promise.resolve(url(b)));assert.deepEqual(stopped.changes,[]);
  console.log('PASS: invite persists through login/restart, Play referrer durability, new-link priority, stale close and disposal');
})().catch(e=>{console.error(e);process.exitCode=1;});
