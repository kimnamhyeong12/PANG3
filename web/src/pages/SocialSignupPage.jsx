import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import WorkRegionFields from '../components/WorkRegionFields.jsx';
import PlacePicker from '../components/PlacePicker.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import { isOptionalWorkRegionValid, parseWorkRegion, serializeWorkRegion } from '../lib/workRegion.js';

export default function SocialSignupPage(){
  const {user,updateUser,logout}=useAuth(),navigate=useNavigate(),location=useLocation();
  const [name,setName]=useState(user?.name||''),[region,setRegion]=useState(()=>parseWorkRegion(user?.workSido,user?.workSigungu));
  const [workplace,setWorkplace]=useState(user?.workplaceAddress?{workplaceAddress:user.workplaceAddress,workplaceLat:user.workplaceLat,workplaceLng:user.workplaceLng}:null);
  const [picking,setPicking]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');const lock=useRef(false);
  if(!user?.socialProfilePending)return <Navigate to="/dashboard" replace/>;
  const submit=async event=>{event.preventDefault();if(lock.current||!name.trim()||!isOptionalWorkRegionValid(region))return;
    lock.current=true;setBusy(true);setError('');
    try{const result=await api.post('/api/auth/social/complete-profile',{name:name.trim(),workSido:region.sido,workSigungu:serializeWorkRegion(region),...workplace},undefined,{timeoutMs:20000});
      if(result?.userId!==user.userId || result.socialProfilePending!==false)throw Error('가입 완료 상태를 확인하지 못했습니다.');
      updateUser(result);const from=location.state?.from; navigate(typeof from==='string' && /^\/(?:dashboard|join\/|admin\/)/.test(from)?from:'/dashboard',{replace:true});
    }catch(failure){setError(failure.message);}finally{lock.current=false;setBusy(false);}};
  return <AuthLayout title="가입 정보 확인" description="로그인한 계정의 기본 정보를 확인해 주세요.">
    <form onSubmit={submit} className="app-form auth-form"><label className="field">이름<input className="input" required maxLength={50} value={name} disabled={busy} onChange={e=>setName(e.target.value)}/></label>
      <WorkRegionFields value={region} onChange={setRegion} disabled={busy}/>
      <button className="btn-secondary" type="button" disabled={busy} onClick={()=>setPicking(true)}>{workplace?.workplaceAddress||'근무지 주소 검색 (선택)'}</button>
      {workplace&&<button className="text-button" type="button" disabled={busy} onClick={()=>setWorkplace(null)}>근무지 삭제</button>}
      {error&&<p className="form-error" role="alert">{error}</p>}
      <button className="btn-primary" disabled={busy||!name.trim()||!isOptionalWorkRegionValid(region)}>{busy?'저장 중…':'가입 완료'}</button>
      <button className="btn-secondary" type="button" disabled={busy} onClick={logout}>취소</button>
    </form>
    {picking&&<PlacePicker title="근무지 주소 검색" onClose={()=>setPicking(false)} onPick={p=>{setWorkplace({workplaceAddress:p.address||p.label,workplaceLat:p.lat,workplaceLng:p.lng});setPicking(false);}}/>}
  </AuthLayout>;
}
