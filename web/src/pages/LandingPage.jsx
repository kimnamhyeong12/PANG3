import { useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import LandingRoute from '../components/LandingRoute.jsx';
import LandingNavigation from '../components/LandingNavigation.jsx';
import LandingGuide from '../components/LandingGuide.jsx';
import LandingSupport from '../components/LandingSupport.jsx';
import LandingReportSample from '../components/LandingReportSample.jsx';
import '../styles/landing.css';
import LandingFeatureArtwork from '../components/LandingFeatureArtwork.jsx';

function WorkspacePreview() {
  const dialog = useRef(null);
  const [app, setApp] = useState(false);
  return <>
    <button type="button" className="pw-preview-open" onClick={() => {
      setApp(window.matchMedia('(max-width: 760px)').matches);
      dialog.current.showModal();
    }}>화면 미리보기</button>
    <dialog ref={dialog} className="pw-preview-dialog" aria-label="핀워크 화면 미리보기">
      <div className="pw-preview-controls">
        <button type="button" aria-pressed={!app} onClick={() => setApp(false)}>웹 대시보드</button>
        <button type="button" aria-pressed={app} onClick={() => setApp(true)}>모바일 앱</button>
        <button type="button" onClick={() => dialog.current.close()} aria-label="미리보기 닫기">×</button>
      </div>
      <figure className="pw-product-preview">
        <div hidden={app}><img src="/samples/web-dashboard.png" width="1440" height="900" alt="방문지 여섯 곳의 업무 현황이 표시된 핀워크 웹 대시보드" /></div>
        <div hidden={!app} className="pw-product-app"><img src="/samples/app-map-private.png" width="856" height="1836" alt="핀워크 앱의 지도와 업무 목록" /></div>
      </figure>
    </dialog>
  </>;
}

export default function LandingPage() {
  const { user } = useAuth();
  const [guidePage, setGuidePage] = useState(0);
  const [supportTab, setSupportTab] = useState('general');
  const navigateSection = event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const hash = link.getAttribute('href');
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    event.preventDefault();
    if (link.dataset.guide !== undefined) setGuidePage(Number(link.dataset.guide));
    if (link.dataset.support) setSupportTab(link.dataset.support);
    if (window.location.hash !== hash) window.history.pushState(window.history.state, '', hash);
    requestAnimationFrame(() => {
      document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
  };
  if (user) return <Navigate to={user.socialProfilePending ? '/complete-profile' : '/dashboard'} replace />;
  return <div className="pw-landing" onClick={navigateSection}>
    <a className="pw-skip" href="#pw-main">본문으로 바로가기</a>
    <LandingNavigation />
    <main id="pw-main">
      <section className="pw-hero">
        <div className="pw-container pw-hero-inner">
          <div className="pw-hero-copy">
            <h1>현장 업무를<br /><span>지도 한 장에.</span></h1>
            <p>방문 순서를 정하고 사진과 메모를 남기세요.<br />현장 기록이 팀의 보고서가 됩니다.</p>
            <div className="pw-hero-actions">
              <Link to="/login" className="pw-button">핀워크 시작하기 <span aria-hidden="true">→</span></Link>
              <WorkspacePreview />
            </div>
          </div>
          <LandingRoute />
        </div>
      </section>
      <section className="pw-features pw-container" id="features">
        <h2>방문지 등록부터 보고서까지</h2>
        <div className="pw-feature-grid">
          <article className="pw-feature-card" id="feature-register"><h3>방문지를 <br />등록하세요.</h3><LandingFeatureArtwork type="register" /></article>
          <article className="pw-feature-card" id="feature-route"><h3>방문 순서를 <br />정리하세요.</h3><LandingFeatureArtwork type="route" /></article>
          <article className="pw-feature-card" id="feature-record"><h3>사진과 메모로 <br />작업을 기록하세요.</h3><LandingFeatureArtwork type="record" /></article>
          <article className="pw-feature-card" id="feature-report"><h3>보고서를 확인하고 <br />내려받으세요.</h3><LandingFeatureArtwork type="report" /></article>
        </div>
      </section>
      <LandingGuide key={guidePage} page={guidePage} onPage={setGuidePage} />
      <LandingReportSample />
      <LandingSupport tab={supportTab} onTab={setSupportTab} />
    </main>
    <footer className="pw-site-footer pw-container"><div className="pw-footer-brand"><Link to="/" className="pw-wordmark">핀워크<span className="pw-wordmark-dot">.</span></Link><p>현장 업무 관리 서비스</p><span>© {new Date().getFullYear()} 핀워크</span></div><nav aria-label="하단 메뉴"><a href="#usage-guide">사용 가이드</a><a href="#report-sample">보고서 샘플</a><a href="#customer-support">고객지원</a><Link to="/support">문의하기</Link><Link to="/privacy">개인정보처리방침</Link><Link to="/account-deletion">계정·자료 삭제</Link></nav></footer>
  </div>;
}
