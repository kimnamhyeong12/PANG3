import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import CustomerSupport from '../components/CustomerSupport.jsx';
import '../styles/support.css';

export default function SupportPage() {
  const { user } = useAuth();
  return <main className="public-support"><header><Link to="/">핀워크</Link><Link to="/dashboard">업무 화면으로</Link></header><CustomerSupport user={user} /></main>;
}
