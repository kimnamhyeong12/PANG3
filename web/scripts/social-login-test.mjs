import assert from 'node:assert/strict';
import { socialLogin } from '../src/lib/socialLogin.js';
const fixture=()=>{
  const calls=[],controller=new AbortController(),popup={location:{},closed:false,close(){this.closed=true;}};
  let response={accessToken:'test-access',userId:1},onStart=()=>{};
  return {calls,controller,popup,setResponse:value=>response=value,onStart:callback=>onStart=callback,
    options:{base:'https://fixture.test',pause:async()=>{},fetcher:async(url,options)=>{
      const path=new URL(url).pathname;calls.push({path,options});if(path.endsWith('/start')){onStart();return {ok:true,json:async()=>({flowId:'flow',pollToken:'secret',authorizationUrl:'https://accounts.google.com/fixture'})};}
      return {ok:true,json:async()=>path.endsWith('/poll')?response:{cancelled:true}};
    }}};
};
const success=fixture();const result=await socialLogin('google',success.popup,success.controller.signal,success.options);
assert.equal(result.userId,1);assert.ok(success.popup.closed);assert.equal(success.calls.length,2);assert.equal(success.calls[1].options.headers['X-Auth-Client'],'web');assert.equal(success.calls[1].options.credentials,'include');
assert.deepEqual(JSON.parse(success.calls[1].options.body),{flowId:'flow',pollToken:'secret'});
const canceled=fixture();canceled.onStart(()=>canceled.controller.abort());
await assert.rejects(socialLogin('kakao',canceled.popup,canceled.controller.signal,canceled.options),{name:'AbortError'});
assert.equal(canceled.calls.at(-1).path,'/api/auth/social/cancel');assert.ok(canceled.popup.closed);
const failed=fixture();failed.setResponse({error:'인증 거절'});await assert.rejects(socialLogin('google',failed.popup,failed.controller.signal,failed.options),/인증 거절/);
assert.equal(failed.calls.at(-1).path,'/api/auth/social/cancel');
const severed=fixture();severed.popup.closed=true;assert.equal((await socialLogin('google',severed.popup,severed.controller.signal,severed.options)).userId,1,'COOP popup state must not prevent successful polling');
console.log('PASS: web cookie credentials, polling secret body, cancellation/rejection revocation and popup isolation');
