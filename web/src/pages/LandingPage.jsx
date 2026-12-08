import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { IconLogo } from '../components/Icons.jsx';
import LandingNavigation from '../components/LandingNavigation.jsx';
import LandingGuide from '../components/LandingGuide.jsx';
import LandingSupport from '../components/LandingSupport.jsx';
import LandingReportSample from '../components/LandingReportSample.jsx';
import '../styles/landing.css';
import LandingFeatureArtwork from '../components/LandingFeatureArtwork.jsx';

const Arrow = () => <span aria-hidden="true">↗</span>;
function WorkspacePreview() {
  return <figure className="pw-product-preview">
    <div className="pw-product-web"><div className="pw-product-bar"><span /><span /><span /><small>웹 대시보드</small></div><img src="/samples/web-dashboard.png" width="1440" height="900" alt="예제 담당자 여섯 곳의 업무 현황이 표시된 실제 핀워크 웹 대시보드" fetchPriority="high" /></div>
    <div className="pw-product-app"><div className="pw-device-screen"><img src="/samples/app-map-private.png" width="856" height="1836" alt="핀워크 앱의 지도와 업무 목록" /></div></div>
  </figure>;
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
      <section className="pw-hero pw-container">
        <div className="pw-hero-copy"><div><span className="pw-eyebrow"><span /> 현장 업무 관리 서비스</span><h1>현장 업무를<br /><span>한곳에서 관리하세요.</span></h1></div>
          <div className="pw-hero-right"><p>방문지를 등록하고 작업 내용을 기록하세요.<br />보고서는 웹에서 확인하고 내려받을 수 있어요.</p><Link to="/login" className="pw-button">핀워크 시작하기 <Arrow /></Link></div>
        </div>
        <WorkspacePreview />

      </section>
      <section className="pw-features pw-container" id="features">
        <h2 className="pw-visually-hidden">핀워크 주요 기능</h2>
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
