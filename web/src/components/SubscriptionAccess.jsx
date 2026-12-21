import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { webSession } from '../api/session.js';
import { useAuth } from '../context/AuthContext.jsx';
import AuthLayout from './AuthLayout.jsx';
import '../styles/subscription.css';

export function SubscriptionPage({ access, error, retry }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);
  const expired = access?.state === 'EXPIRED';
  const refresh = async () => {
    if (checking) return;
    setChecking(true);
    try { await retry?.(); } finally { setChecking(false); }
  };
  return <div className="subscription-page"><AuthLayout
    title={error ? '이용 상태를 확인하지 못했습니다' : expired ? '7일 체험이 종료됐어요' : '핀워크 구독 안내'}
    description={error ? '잠시 연결이 끊겼어요. 다시 확인하거나 고객센터에 문의해 주세요.' : '로그인은 완료됐어요. 앱에서 구독하면 같은 계정으로 웹에서도 업무를 이어갈 수 있어요.'}>
    <div className="subscription-body">
      <div className="subscription-account"><span className="subscription-avatar">{user?.name?.[0] || 'P'}</span><div><strong>{user?.name || '핀워크 회원'}</strong><span>{user?.loginId || '로그인된 계정'}</span></div><span className="subscription-badge">{error ? '확인 필요' : expired ? '체험 종료' : access?.state === 'TRIAL' ? '무료 체험' : '이용 안내'}</span></div>
      {!error && <>
        {access?.state === 'TRIAL' && <div className="subscription-trial"><strong>남은 무료 체험</strong><p>방문지 {access.visitsRemaining}곳 · 보고서 {access.reportsRemaining}건</p><span>{new Date(access.trialEndsAt).toLocaleDateString('ko-KR')}까지 이용할 수 있어요.</span></div>}
        <section className="subscription-guide" aria-label="웹 이용 방법">
          <h2>앱에서 구독하고, 웹에서도 함께</h2>
          <ol><li><span>1</span><div><strong>Android 핀워크 앱에서 구독</strong><p>이미 결제했다면 앱에서 구매 복원을 해주세요.</p></div></li><li><span>2</span><div><strong>같은 계정으로 웹 이용</strong><p>지금 로그인한 계정과 앱 계정이 같은지 확인해 주세요.</p></div></li></ol>
        </section>
        <p className="subscription-note">웹에서는 별도 결제를 받지 않아요. 구독 확인 후 방문지·보고서와 그룹 기능을 이용할 수 있어요.</p>
      </>}
      <div className="subscription-actions"><button type="button" className="btn-primary" onClick={refresh} disabled={checking}>{checking ? '이용 상태 확인 중…' : error ? '다시 확인' : '구독 상태 다시 확인'}</button>
        {access?.canUseBusiness && <Link className="btn-secondary" to="/dashboard">개인 업무 계속하기</Link>}
        <button type="button" className="btn-secondary" onClick={() => { logout(); navigate('/login', { replace: true }); }}>다른 계정으로 로그인</button></div>
      <nav className="subscription-links" aria-label="계정 및 이용 도움말"><Link to="/settings">계정 설정·탈퇴</Link><Link to="/support">고객센터</Link><Link to="/privacy">개인정보처리방침</Link></nav>
    </div>
  </AuthLayout></div>;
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
