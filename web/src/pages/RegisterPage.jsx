import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import WorkRegionFields from '../components/WorkRegionFields.jsx';
import PlacePicker from '../components/PlacePicker.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import { isOptionalWorkRegionValid, serializeWorkRegion } from '../lib/workRegion.js';

export default function RegisterPage() {
  const {user}=useAuth(),navigate=useNavigate(),location=useLocation();
  const [loginId,setId]=useState(''),[checked,setChecked]=useState(''),[idMessage,setIdMessage]=useState(''),[checking,setChecking]=useState(false);
  const [name,setName]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[email,setEmail]=useState('');
  const [region,setRegion]=useState({sido:'',sigungu:'',gu:''}),[workplace,setWorkplace]=useState(null),[picking,setPicking]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const latest=useRef(''),lock=useRef(false);
  if(user)return <Navigate to="/dashboard" replace/>;
  const valid=!!name.trim() && !!loginId.trim() && checked===loginId.trim() && password.length>=8 && password===confirm && isOptionalWorkRegionValid(region);
  const check=async()=>{
    const value=loginId.trim();if(checking || !value)return;setChecking(true);setChecked('');setIdMessage('');
    try{const result=await api.get('/api/auth/login-id/availability',{loginId:value},{timeoutMs:12000});
      if(latest.current.trim()!==value)return;
      if(result.available){setChecked(value);setIdMessage('사용할 수 있는 아이디입니다.');}else setIdMessage('이미 사용 중인 아이디입니다.');
    }catch(failure){if(latest.current.trim()===value)setIdMessage(failure.message);}finally{setChecking(false);}
  };
  const submit=async event=>{
    event.preventDefault();if(lock.current || !valid)return;lock.current=true;setBusy(true);setError('');
    try{await api.post('/api/auth/register',{loginId:loginId.trim(),password,name:name.trim(),email:email.trim(),workSido:region.sido,workSigungu:serializeWorkRegion(region),...workplace},undefined,{timeoutMs:20000});
      navigate('/login',{replace:true,state:{from:location.state?.from,registered:true}});
    }catch(failure){setError(failure.message);}finally{lock.current=false;setBusy(false);}
  };
  return <AuthLayout title="회원가입" description="핀워크에서 사용할 계정 정보를 입력해 주세요.">
    <form className="app-form auth-form" onSubmit={submit}>
      <label className="field">아이디<input className="input" value={loginId} maxLength={50} autoComplete="username" required disabled={busy} onChange={e=>{latest.current=e.target.value;setId(e.target.value);setChecked('');setIdMessage('');}}/></label>
      <button type="button" className="btn-secondary" disabled={busy||checking||!loginId.trim()} onClick={check}>{checking?'확인 중…':'중복 확인'}</button>
      {idMessage&&<p role="status">{idMessage}</p>}
      <label className="field">이름<input className="input" value={name} maxLength={50} required disabled={busy} onChange={e=>setName(e.target.value)}/></label>
      <label className="field">비밀번호<input className="input" type="password" autoComplete="new-password" minLength={8} value={password} required disabled={busy} onChange={e=>setPassword(e.target.value)}/></label>
      <label className="field">비밀번호 확인<input className="input" type="password" autoComplete="new-password" value={confirm} required disabled={busy} onChange={e=>setConfirm(e.target.value)}/></label>
      {confirm&&confirm!==password&&<p className="form-error">비밀번호가 일치하지 않습니다.</p>}
      <WorkRegionFields value={region} onChange={setRegion} disabled={busy}/>
      <button type="button" className="btn-secondary" disabled={busy} onClick={()=>setPicking(true)}>{workplace?.workplaceAddress || '근무지 주소 검색 (선택)'}</button>
      {workplace&&<button type="button" className="text-button" disabled={busy} onClick={()=>setWorkplace(null)}>근무지 삭제</button>}
      <label className="field">이메일 (선택)<input className="input" type="email" value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/></label>
      {error&&<p role="alert" className="form-error">{error}</p>}
      <button className="btn-primary" disabled={busy||checking||!valid}>{busy?'가입 중…':'회원가입'}</button>
    </form><Link className="auth-back-link" to="/login" state={{from:location.state?.from}}>로그인으로 돌아가기</Link>
    {picking&&<PlacePicker title="근무지 주소 검색" onClose={()=>setPicking(false)} onPick={p=>{setWorkplace({workplaceAddress:p.address||p.label,workplaceLat:p.lat,workplaceLng:p.lng});setPicking(false);}}/>}
  </AuthLayout>;
}
