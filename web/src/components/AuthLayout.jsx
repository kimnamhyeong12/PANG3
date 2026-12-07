import { Link } from 'react-router-dom';
import { IconLogo } from './Icons.jsx';
import '../styles/auth.css';

export default function AuthLayout({ title, description, children }) {
  return <main className="auth-page"><section className="card auth-card" aria-labelledby="auth-title">
    <Link to="/" className="login-brand auth-brand" aria-label="핀워크 홈으로">
      <span className="header-logo"><IconLogo size={22}/></span><span className="header-title">핀워크</span>
    </Link>
    <header className="auth-heading"><h1 id="auth-title">{title}</h1>{description&&<p>{description}</p>}</header>
    {children}
  </section></main>;
}
