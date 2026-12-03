import { useEffect, useRef, useState } from 'react';
import { socialLogin } from '../lib/socialLogin.js';
import { webSession } from '../api/session.js';

export default function SocialLoginButtons({ disabled, onLogin }) {
  const [providers,setProviders]=useState({}),[error,setError]=useState(''),[pending,setPending]=useState(''),[revision,setRevision]=useState(0);
  const controller=useRef(null);
  useEffect(()=>{
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);let active=true;
    fetch(new URL('/api/auth/social/providers',import.meta.env.VITE_API_BASE_URL || window.location.origin),{signal:abort.signal})
      .then(async response=>{if(!response.ok)throw Error();return response.json();})
      .then(result=>{if(active){setProviders(result);setError('');}}).catch(()=>{if(active)setError('로그인 연결을 확인하지 못했습니다.');}).finally(()=>clearTimeout(timer));
    return()=>{active=false;clearTimeout(timer);abort.abort();};
  },[revision]);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const start=async provider=>{
    if(controller.current || disabled)return;
    const popup=window.open('about:blank','pinwork-social-login','width=520,height=720');
    if(!popup){setError('브라우저에서 인증 팝업을 허용해 주세요.');return;}
    // The OAuth page does not need access to the window that opened it.
    popup.opener=null;
    const abort=new AbortController();controller.current=abort;setPending(provider);setError('');
    try { const result=await socialLogin(provider,popup,abort.signal);if(abort.signal.aborted)await webSession.logout().catch(()=>{});else await onLogin(result); }
    catch(failure){if(!abort.signal.aborted)setError(failure.name==='AbortError'?'로그인을 취소했습니다.':failure.message);}
    finally{if(controller.current===abort){controller.current=null;setPending('');}}
  };
  return <div><div className="action-row">{['google','kakao'].map(provider=><button type="button" key={provider} className={`btn-secondary social-provider social-provider-${provider}`}
    disabled={disabled || !!pending || !providers[provider]} onClick={()=>start(provider)}>{provider==='google'?'Google':'카카오'}로 계속하기</button>)}</div>
    {pending&&<button type="button" className="text-button" onClick={()=>controller.current?.abort()}>인증 취소</button>}
    {error&&<p role="alert" className="form-error">{error}<button type="button" className="text-button" onClick={()=>setRevision(v=>v+1)}>연결 다시 확인</button></p>}
  </div>;
}
