import { visibleLoginId } from '../../../frontend/utils/accountIdentity.js';
import useLiveRevision from '../components/useLiveRevision.js';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useGroup } from '../context/GroupContext.jsx';
import { api, errorMessage } from '../api/client.js';
import { fetchGroupMembers } from '../api/groups.js';
import WorkRegionFields from '../components/WorkRegionFields.jsx';
import { parseWorkRegion, serializeWorkRegion, isOptionalWorkRegionValid } from '../lib/workRegion.js';
import Modal from '../components/Modal.jsx';
import ErrorBlock from '../components/ErrorBlock.jsx';
import { LoadingBlock } from '../components/Loading.jsx';
import { IconLogout } from '../components/Icons.jsx';
import { EmailEnrollment } from './AccountRecoveryPage.jsx';

function InviteLinkModal({ groupId, onClose }) {
  const [link, setLink] = useState(''), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState(''), [retry, setRetry] = useState(0);
  const creation = useRef(null);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    const key = `${groupId}:${retry}`;
    if (creation.current?.key !== key) creation.current = { key, promise: api.post(`/api/groups/${groupId}/invite-links`, {}) };
    creation.current.promise.then(result => {
      if (!active) return;
      if (!result?.url) throw Error('초대 링크를 만들지 못했습니다.');
      setLink(result.url);
    }).catch(e => { if (active) setError(errorMessage(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [groupId, retry]);
  return <Modal title="팀원 초대" onClose={onClose}>
    {loading ? <LoadingBlock label="초대 링크를 만드는 중…" /> : error ? <ErrorBlock message={error} onRetry={() => setRetry(v => v + 1)} /> : <>
      <p>아래 링크를 공유하면 팀원을 초대할 수 있습니다.</p>
      <label className="field">초대 링크<input className="input" readOnly value={link} onFocus={e => e.target.select()} /></label>
      <button className="btn-primary btn-inline" onClick={async () => { try { await navigator.clipboard.writeText(link); setNotice('초대 링크를 복사했습니다.'); } catch { setNotice('초대 링크를 선택해 복사해 주세요.'); } }}>링크 복사</button>
      {notice && <p role="status" className="field-hint">{notice}</p>}
    </>}
  </Modal>;
}

export function MembersSection({ groupId, user, canManage = false, onLeave, onChanged }) {
  const liveRevision = useLiveRevision(['groups']);
  const [members, setMembers] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  const [inviteOpen, setInviteOpen] = useState(false), [removing, setRemoving] = useState(null), [busy, setBusy] = useState(false), [removeError, setRemoveError] = useState(''), [notice, setNotice] = useState('');
  const removeLock = useRef(false);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    fetchGroupMembers(groupId, user.userId).then(rows => { if (active) setMembers(rows || []); }).catch(e => { if (active) setError(errorMessage(e, '팀원 목록을 불러오지 못했습니다.')); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [groupId, user.userId, revision, liveRevision]);
  async function removeMember() {
    if (removeLock.current || !removing) return;
    removeLock.current = true; setBusy(true); setRemoveError('');
    try {
      await api.delete(`/api/groups/${groupId}/members/${removing.userId}`, { userId: user.userId });
      setMembers(rows => rows.filter(m => m.userId !== removing.userId)); setNotice(`${removing.name}님을 그룹에서 제외했습니다.`); setRemoving(null);
      await onChanged?.();
    } catch (e) { setRemoveError(errorMessage(e)); }
    finally { removeLock.current = false; setBusy(false); }
  }
  return <section className="panel group-members-panel" aria-label="팀원 관리">
    <div className="panel-header"><h2 className="panel-title">팀원 관리 {!loading && !error && <span className="panel-count">{members.length}명</span>}</h2><div className="group-members-actions"><button className="btn-primary btn-inline" disabled={busy} onClick={() => setInviteOpen(true)}>팀원 초대</button>{onLeave && <button className="btn-secondary" disabled={busy} onClick={onLeave}>그룹 탈퇴</button>}</div></div>
    <div className="group-members-scroll" tabIndex={0} aria-label="팀원 목록">
      {notice && <p role="status" className="form-success panel-notice">{notice}</p>}
      {loading ? <LoadingBlock /> : error ? <ErrorBlock message={error} onRetry={() => setRevision(v => v + 1)} /> : !members.length ? <p className="table-empty">팀원이 없습니다.</p> : <ul className="group-member-list">{members.map(m => <li key={m.userId}><span><strong>{m.name}</strong>{Number(m.userId) === Number(user.userId) && <span className="badge badge-navy badge-inline">나</span>}</span>{canManage && Number(m.userId) !== Number(user.userId) && m.role !== 'LEADER' && <button className="btn-secondary" disabled={busy} aria-label={`${m.name} 팀원 제외`} onClick={() => { setRemoveError(''); setRemoving(m); }}>팀원 제외</button>}</li>)}</ul>}
    </div>

    {inviteOpen && <InviteLinkModal groupId={groupId} onClose={() => setInviteOpen(false)} />}
    {removing && <Modal title="팀원 제외" onClose={() => !busy && setRemoving(null)}><p>{removing.name}님을 그룹에서 제외하시겠습니까?</p>{removeError && <p role="alert" className="form-error">{removeError}</p>}<div className="action-row"><button className="btn-secondary" disabled={busy} onClick={() => setRemoving(null)}>취소</button><button className="btn-primary btn-inline" disabled={busy} onClick={removeMember}>{busy ? '처리 중…' : '팀원 제외'}</button></div></Modal>}
  </section>;
}

export function RegionSection({ groupId, group, user, onSaved }) {
  const [name, setName] = useState(group?.groupName || '');
  const [region, setRegion] = useState(() => parseWorkRegion(group?.regionSido, group?.regionSigungu));
  const [saving, setSaving] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const lock = useRef(false), base = useRef(group);
  const canEdit = group?.role === 'LEADER' && !(group.personal || group.personalWorkspace);
  const dirty = name !== (group?.groupName || '') || region.sido !== (group?.regionSido || '') || serializeWorkRegion(region) !== (group?.regionSigungu || '');
  useEffect(() => {
    const old = base.current; base.current = group;
    if (old?.groupId === groupId && (name !== (old?.groupName || '') || region.sido !== (old?.regionSido || '') || serializeWorkRegion(region) !== (old?.regionSigungu || ''))) {
      setError('다른 기기에서 기본정보가 변경되었습니다. 작성 중인 내용은 유지됩니다.'); return;
    }
    setName(group?.groupName || ''); setRegion(parseWorkRegion(group?.regionSido, group?.regionSigungu));
  }, [groupId, group?.groupName, group?.regionSido, group?.regionSigungu]);
  const save = async () => {
    if (lock.current || !canEdit || !name.trim() || !isOptionalWorkRegionValid(region)) return;
    lock.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const updated = await api.patch(`/api/groups/${groupId}/basics`, {leaderUserId:user.userId, name:name.trim(), regionSido:region.sido,
        regionSigungu:serializeWorkRegion(region), regionAdmCode:region.sido === group.regionSido && serializeWorkRegion(region) === group.regionSigungu ? group.regionAdmCode : ''});
      base.current = updated; setName(updated.groupName);
      await onSaved?.(); setNotice('그룹 기본정보를 저장했습니다.');
    } catch (failure) { setError(errorMessage(failure)); } finally { lock.current = false; setSaving(false); }
  };
  return <section className="panel group-region-panel" aria-label="그룹 기본정보">
    <div className="panel-header"><h2 className="panel-title">기본 정보</h2></div><div className="settings-body">
      {canEdit ? <><label className="field">그룹명<input className="input" value={name} onChange={e => setName(e.target.value)} maxLength={100} disabled={saving}/></label>
        <WorkRegionFields label="활동지역" value={region} onChange={setRegion} disabled={saving}/>
        <button className="btn-primary btn-inline" disabled={saving || !dirty || !name.trim() || !isOptionalWorkRegionValid(region)} onClick={save}>{saving ? '저장 중…' : '기본정보 저장'}</button></>
        : <><div className="settings-row"><span className="settings-label">그룹명</span><span className="settings-value">{group?.groupName}</span></div>
          <div className="settings-row"><span className="settings-label">활동지역</span><span className="settings-value">{[group?.regionSido,group?.regionSigungu].filter(Boolean).join(' ') || '미설정'}</span></div></>}
      {error && <p role="alert" className="form-error">{error}</p>}{notice && <p role="status" className="form-success">{notice}</p>}
    </div>
  </section>;
}

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const { groupId, currentGroup, reload } = useGroup();
  const navigate = useNavigate();

  return (
    <>

      <div className="settings-grid">
        <MembersSection groupId={groupId} user={user} />
        <div className="settings-side">
          <EmailEnrollment />
          <RegionSection groupId={groupId} group={currentGroup} user={user} onSaved={reload} />
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">계정</h2>
            </div>
            <div className="settings-body">
              <div className="settings-row">
                <span className="settings-label">로그인</span>
                <span className="settings-value">
                  {user.name}{visibleLoginId(user.loginId)&&` (${visibleLoginId(user.loginId)})`}
                </span>
              </div>
              <button
                type="button"
                className="btn-secondary btn-logout"
                onClick={() => {
                  logout();
                  navigate('/login', { replace: true });
                }}
              >
                <IconLogout size={16} />
                로그아웃
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
