import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { webSession } from '../api/session.js';

export function SubscriptionPage({ access, error, retry }) {
  return <main style={{maxWidth:560,margin:'64px auto',padding:24}}>
    <h1>{error?'이용 상태를 확인하지 못했습니다':access?.state==='EXPIRED'?'7일 체험이 종료됐어요':'핀워크 구독 안내'}</h1>
    {error?<><p>연결을 확인한 후 다시 시도해 주세요.</p><button onClick={retry}>다시 확인</button></>:<>
      <p>가입 후 7일 동안 개인 방문지 총 7곳과 현장 보고서 총 7건을 결제 없이 만들 수 있어요. 하루 1개 제한은 없어요.</p>
      {access?.state==='TRIAL'&&<p>남은 방문지 {access.visitsRemaining}곳 · 보고서 {access.reportsRemaining}건<br/>체험 종료: {new Date(access.trialEndsAt).toLocaleDateString('ko-KR')}</p>}
      <p>그룹 기능과 체험 종료 후 기존 자료 조회·다운로드를 포함한 업무 기능은 구독 후 이용할 수 있어요.</p>
      <p>Android 핀워크 앱에서 Google Play 구독을 신청하거나 구매 복원한 후 같은 핀워크 계정으로 로그인해 주세요. 웹에서는 결제를 받지 않아요.</p>
      <button onClick={retry}>구독 상태 다시 확인</button>
      {access?.canUseBusiness&&<p><Link to="/dashboard">개인 업무 계속하기</Link></p>}
    </>}
    <p><Link to="/settings">계정 설정·탈퇴</Link> · <Link to="/support">고객센터</Link> · <Link to="/privacy">개인정보처리방침</Link></p>
  </main>;
}

export default function SubscriptionAccess({ pageOnly=false }) {
  const location=useLocation();
  const [access,setAccess]=useState(null),[error,setError]=useState(false);
  async function refresh() {
    try {
      const response=await webSession.fetch('/api/billing/play/status');
      if(!response.ok) throw Error('access-unavailable');
      const result=await response.json();
      if(typeof result?.enforced!=='boolean' || typeof result?.canUseBusiness!=='boolean' || typeof result?.groupAccess!=='boolean') throw Error('invalid-access-status');
      setAccess(result); setError(false);
    } catch { setError(true); }
  }
  useEffect(()=>{void refresh();window.addEventListener('focus',refresh);window.addEventListener('pinwork:subscription-required',refresh);
    return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('pinwork:subscription-required',refresh);};},[location.pathname]);
  if(error) return <SubscriptionPage error retry={refresh}/>;
  if(!access) return <main style={{padding:32}}>이용 상태를 확인하고 있어요…</main>;
  const teamRoute=/^\/(groups(?:\/|$)|projects(?:\/|$)|transfers(?:\/|$))/.test(location.pathname) && location.pathname!=='/groups/select';
  if(pageOnly || (access.enforced && (!access.canUseBusiness || (teamRoute&&!access.groupAccess))))
    return <SubscriptionPage access={access} retry={refresh}/>;
  return <Outlet/>;
}
