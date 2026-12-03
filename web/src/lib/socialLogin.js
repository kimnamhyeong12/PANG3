const aborted = () => Object.assign(new Error('로그인을 취소했습니다.'), {name:'AbortError'});
export async function socialLogin(provider, popup, signal, {fetcher=window.fetch.bind(window), pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)), base=import.meta.env.VITE_API_BASE_URL || window.location.origin} = {}) {
  let attempt, completed = false;
  const post = async (path, body, abortSignal) => {
    const timeout = new AbortController(), cancel = () => timeout.abort();
    if (abortSignal?.aborted) cancel(); else abortSignal?.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(cancel,12000);
    try {
      const response=await fetcher(new URL('/api/auth/social/'+path,base),{method:'POST',credentials:'include',signal:timeout.signal,
        headers:{'Content-Type':'application/json','X-Auth-Client':'web'},body:JSON.stringify(body)});
      const result=await response.json();
      if (!response.ok || result.error) throw Error(result.message || result.error || '간편 로그인에 실패했습니다.');
      return result;
    } finally { clearTimeout(timer);abortSignal?.removeEventListener('abort',cancel); }
  };
  try {
    // Claim the attempt before cancellation so every abandoned flow is revoked.
    attempt=await post(provider+'/start',{});
    if(signal.aborted)throw aborted();
    const authorization=new URL(attempt.authorizationUrl);
    if(authorization.protocol!=='https:')throw Error('인증 주소를 확인하지 못했습니다.');
    popup.location.href=authorization.href;
    const deadline=Date.now()+300000;
    while(Date.now()<deadline) {
      await pause(1500); if(signal.aborted)throw aborted();
      const result=await post('poll',{flowId:attempt.flowId,pollToken:attempt.pollToken},signal);
      if(result.pending)continue;
      if(signal.aborted)throw aborted();
      if(!result.accessToken || !result.userId)throw Error('로그인 결과를 확인하지 못했습니다.');
      completed=true;return result;
    }
    throw Error('인증 시간이 지났습니다. 다시 시도해 주세요.');
  } finally {
    popup.close();
    if(attempt && !completed)await post('cancel',{flowId:attempt.flowId,pollToken:attempt.pollToken}).catch(()=>{});
  }
}
