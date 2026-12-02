import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useGroup } from '../context/GroupContext.jsx';
import { api, errorMessage } from '../api/client.js';
import AppIcon from '../components/AppIcon.jsx';
import '../styles/groupJoin.css';
const configuredDownload = import.meta.env.VITE_ANDROID_DOWNLOAD_URL || '';
const downloadUrl = /^https:\/\/[^\s]+$/.test(configuredDownload) ? configuredDownload : null;
export default function GroupJoinPage(){
  const {token}=useParams(),{user}=useAuth(),{reload,setGroupId}=useGroup(),navigate=useNavigate();
  const [preview,setPreview]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const valid=/^[A-Za-z0-9_-]{43}$/.test(token||'');
  useEffect(()=>{if(!user||!valid)return;let active=true;setPreview(null);setError('');api.get(`/api/group-invite-links/${token}`).then(data=>{if(active)setPreview(data);}).catch(failure=>{if(active)setError(errorMessage(failure,'초대를 확인하지 못했습니다.'));});return()=>{active=false;};},[token,user?.userId,valid]);
  const join=async()=>{if(busy||!preview)return;setBusy(true);setError('');try{const result=preview.alreadyMember?preview:await api.post(`/api/group-invite-links/${token}/join`);await reload();setGroupId(result.groupId);navigate('/dashboard',{replace:true});}catch(failure){setError(errorMessage(failure,'그룹 참여 실패'));}finally{setBusy(false);}};
  return <main className="group-invite-page">
    <div className="group-invite-brand"><span className="group-invite-brand-mark"><AppIcon name="location" /></span><span>pinwork<span className="group-invite-brand-dot">.</span></span></div>
    <section className="group-invite-card" aria-labelledby="invite-title">
      <div className="group-invite-art" aria-hidden="true"><span className="group-invite-orbit" /><span className="group-invite-person group-invite-person-back"><AppIcon name="person" /></span><span className="group-invite-person"><AppIcon name="people" /></span><span className="group-invite-plus">+</span></div>
      <span className="group-invite-eyebrow">GROUP INVITATION</span>
      <h1 id="invite-title">{valid ? <>같은 현장, 함께하는 팀.<br />핀워크에서 시작하세요.</> : '초대 링크를 확인해 주세요.'}</h1>
      <p className="group-invite-description">{valid ? '방문지를 나누고, 현장의 기록을 모으세요.\n초대한 팀에 참여할 수 있습니다.' : '링크가 올바르지 않습니다.\n그룹장에게 새 초대 링크를 요청해 주세요.'}</p>
      {valid && <>
        {preview && <div className="group-invite-team"><span className="group-invite-team-icon"><AppIcon name="people-outline" /></span><div><small>초대받은 그룹</small><h2>{preview.groupName}</h2></div><AppIcon name="checkmark-circle" /></div>}
        <div className="group-invite-actions">
          <a className="group-invite-primary" href={`pang3://join?token=${token}`}><AppIcon name="phone-portrait-outline" /><span>핀워크 앱에서 열기</span><AppIcon name="arrow-forward" /></a>
          {downloadUrl && <a className="group-invite-secondary" href={downloadUrl}><AppIcon name="download-outline" /><span>Android 앱 설치</span></a>}
          {!user ? <><div className="group-invite-divider"><span>앱 없이 참여하려면</span></div><Link className="group-invite-secondary" to="/login" state={{from:`/join/${token}`}}><AppIcon name="log-in-outline" /><span>웹에서 로그인하고 참여하기</span><AppIcon name="arrow-forward" /></Link></>
            : preview ? <button className="group-invite-secondary" disabled={busy} onClick={join}><AppIcon name="people-outline" /><span>{busy?'참여 중…':preview.alreadyMember?'그룹으로 이동':'이 그룹에 참여하기'}</span><AppIcon name="arrow-forward" /></button>
              : !error && <p className="group-invite-loading" role="status">초대 정보를 확인하고 있어요…</p>}
        </div>
        {error && <div role="alert" className="group-invite-error"><AppIcon name="alert-circle-outline" /><span>{error}</span></div>}
        {!user && <p className="group-invite-footnote">앱이 설치되어 있다면 바로 열 수 있어요.<br />로그인 후에도 이 초대 화면으로 돌아옵니다.</p>}
      </>}
    </section>
    <p className="group-invite-footer">현장 업무의 시작과 끝, 핀워크</p>
  </main>;
}
