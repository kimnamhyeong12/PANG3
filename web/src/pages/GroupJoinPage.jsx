import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import AppIcon from '../components/AppIcon.jsx';
import { inviteHandoff } from '../lib/inviteHandoff.js';
import '../styles/groupJoin.css';

export default function GroupJoinPage() {
  const { token } = useParams();
  const links = inviteHandoff(token, import.meta.env.VITE_ANDROID_DOWNLOAD_URL);
  const android = /Android/i.test(navigator.userAgent);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    setNotice('');
    if (!android || !links) return;
    // Verified App Links open before the browser; some webviews require a tap.
    const timer = setTimeout(() => {
      if (document.visibilityState === 'visible') window.location.replace(links.intent);
    }, 180);
    return () => clearTimeout(timer);
  }, [token, android, links?.intent]);
  return <main className="invite-handoff">
    <div className="invite-handoff-brand"><span><AppIcon name="location" /></span>pinwork<span className="invite-handoff-dot">.</span></div>
    <section className="invite-handoff-content" aria-labelledby="invite-title">
      <div className="invite-handoff-icon" aria-hidden="true"><AppIcon name={links ? 'people' : 'alert-circle-outline'} /></div>
      <h1 id="invite-title">{links ? '그룹 초대' : '초대 링크를 확인해 주세요.'}</h1>
      {links ? <div className="invite-handoff-actions">
        <a className="invite-handoff-primary" href={android ? links.intent : links.app}>앱 열기<AppIcon name="arrow-forward" /></a>
        {links.store ? <a className="invite-handoff-secondary" href={links.store}>앱 설치</a>
          : <button className="invite-handoff-secondary" onClick={() => setNotice('아직 출시 준비 중이에요.')}>앱 설치</button>}
      </div> : <p>새 초대 링크를 요청해 주세요.</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  </main>;
}
