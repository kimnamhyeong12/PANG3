import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { IconLogo } from '../components/Icons.jsx';
import LandingSupport from '../components/LandingSupport.jsx';
import '../styles/landing.css';

export default function HelpPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('general');
  return <div className="pw-landing pw-help-page">
    <header className="pw-nav"><div className="pw-container pw-nav-inner"><Link to="/" className="pw-wordmark"><span className="pw-logo-mark"><IconLogo size={23}/></span>핀워크<span className="pw-wordmark-dot">.</span></Link><Link className="pw-button pw-button-small" to={user ? '/dashboard' : '/login'}>{user ? '업무로 돌아가기' : '로그인 / 회원가입'}</Link></div></header>
    <main><div className="pw-container pw-help-heading"><Link to="/">← 서비스 소개</Link><h1>고객센터</h1><p>이용 방법을 확인하고, 해결되지 않는 문제는 문의해 주세요.</p></div><LandingSupport tab={tab} onTab={setTab}/></main>
    <footer className="pw-container pw-site-footer"><Link to="/">핀워크 홈</Link><Link to="/privacy">개인정보처리방침</Link></footer>
  </div>;
}
