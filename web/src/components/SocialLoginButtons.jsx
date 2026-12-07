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
  return <div><div className="action-row auth-social-buttons">{['google','kakao'].map(provider=><button type="button" key={provider} className={`btn-secondary social-provider social-provider-${provider}`}
    disabled={disabled || !!pending || !providers[provider]} onClick={()=>start(provider)}>
      <span className="social-provider-icon" aria-hidden="true">{provider==='google'?<svg viewBox="0 0 24 24"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.61 4.61 0 0 1-2 3.03v2.52h3.24c1.9-1.75 2.98-4.33 2.98-7.38Z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.52c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.6A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.41 13.9a6 6 0 0 1 0-3.8V7.5H3.07a10 10 0 0 0 0 9l3.34-2.6Z"/><path fill="#EA4335" d="M12 5.98c1.47 0 2.79.5 3.82 1.5l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.93 5.5l3.34 2.6C7.2 7.74 9.4 5.98 12 5.98Z"/></svg>:<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3C6.48 3 2 6.46 2 10.73c0 2.75 1.86 5.16 4.65 6.54l-.95 3.56c-.08.3.26.54.52.37l4.19-2.77c.52.06 1.05.09 1.59.09 5.52 0 10-3.46 10-7.73S17.52 3 12 3Z"/></svg>}</span>
      <span>{pending===provider?'인증 중…':`${provider==='google'?'Google':'카카오'}로 계속하기`}</span>
    </button>)}</div>
    {pending&&<button type="button" className="text-button" onClick={()=>controller.current?.abort()}>인증 취소</button>}
    {error&&<p role="alert" className="form-error">{error}<button type="button" className="text-button" onClick={()=>setRevision(v=>v+1)}>연결 다시 확인</button></p>}
  </div>;
}
