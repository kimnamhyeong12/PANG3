import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import LandingRoute from '../components/LandingRoute.jsx';
import LandingNavigation from '../components/LandingNavigation.jsx';
import LandingGuide from '../components/LandingGuide.jsx';
import LandingReportSample from '../components/LandingReportSample.jsx';
import '../styles/landing.css';
import LandingFeatureArtwork from '../components/LandingFeatureArtwork.jsx';

export default function LandingPage() {
  const { user } = useAuth();
  const [guidePage, setGuidePage] = useState(0);
  const navigateSection = event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const hash = link.getAttribute('href');
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    event.preventDefault();
    if (link.dataset.guide !== undefined) setGuidePage(Number(link.dataset.guide));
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
            <h1>현장 업무를<br /><span>앱 하나에.</span></h1>
            <p>방문지 관리부터 길 안내, 현장 보고서 작성까지.<br />핀워크 하나로 가능해요.</p>

          </div>
          <LandingRoute />
        </div>
      </section>
      <section className="pw-features pw-container" id="features">
        <h2>방문지 등록부터 보고서까지</h2>
        <div className="pw-feature-grid">
          <article className="pw-feature-card" id="feature-register"><h3>방문지를 <br />등록하세요.</h3><LandingFeatureArtwork type="register" /></article>
          <article className="pw-feature-card" id="feature-route"><h3>추천 경로를 확인하고<br />효율적으로 방문하세요.</h3><LandingFeatureArtwork type="route" /></article>
          <article className="pw-feature-card" id="feature-record"><h3>현장에서 바로<br />보고서를 작성하세요.</h3><LandingFeatureArtwork type="record" /></article>
          <article className="pw-feature-card" id="feature-report"><h3>보고서를 확인하고 <br />내려받으세요.</h3><LandingFeatureArtwork type="report" /></article>
        </div>
      </section>
      <LandingGuide key={guidePage} page={guidePage} onPage={setGuidePage} />
      <LandingReportSample />
    </main>
    <footer className="pw-site-footer pw-container"><div className="pw-footer-brand"><Link to="/" className="pw-wordmark">핀워크<span className="pw-wordmark-dot">.</span></Link><p>현장 업무 관리 서비스</p><span>© {new Date().getFullYear()} 핀워크</span></div><nav aria-label="하단 메뉴"><a href="#usage-guide">사용 가이드</a><a href="#report-sample">보고서 샘플</a><Link to="/help">고객센터</Link><Link to="/privacy">개인정보처리방침</Link><Link to="/account-deletion">계정·자료 삭제</Link></nav></footer>
  </div>;
}
