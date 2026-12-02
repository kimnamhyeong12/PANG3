import useLiveRevision from '../components/useLiveRevision.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useGroup } from '../context/GroupContext.jsx';
import { TRANSFER_STATUS, acceptTransfer, fetchTransfers, rejectTransfer } from '../api/transfers.js';
import { formatDateTime } from '../utils/format.js';
import NewTransferModal from '../components/transfer/NewTransferModal.jsx';
import { IconPlus } from '../components/Icons.jsx';
import ErrorBlock from '../components/ErrorBlock.jsx';
import { SkeletonTable } from '../components/Loading.jsx';
import { errorMessage } from '../api/client.js';
import { useSearchParams } from 'react-router-dom';

const STATUS_VIEW = {
  [TRANSFER_STATUS.PENDING]: { label: '대기', tone: 'amber' },
  [TRANSFER_STATUS.ACCEPTED]: { label: '수락', tone: 'green' },
  [TRANSFER_STATUS.REJECTED]: { label: '거절', tone: 'red' },
};

function TransferStatusPill({ status }) {
  const view = STATUS_VIEW[status] ?? { label: status ?? '-', tone: 'gray' };
  return <span className={`pill pill-${view.tone}`}>{view.label}</span>;
}

function TransferItem({ item, canRespond, busy, onRespond }) {
  const area = [item.sigungu, item.adminDong].filter(Boolean).join(' ') || '-';
  return (
    <li className="transfer-item" id={`transfer-${item.id}`}>
      <div className="transfer-main">
        <div className="transfer-people">
          <span>{item.senderName}</span>
          <span className="transfer-arrow">→</span>
          <span>{item.recipientName}</span>
          <TransferStatusPill status={item.status} />
        </div>
        <div className="transfer-meta">
          <span>{area}</span>
          <span>업무 {item.taskIds?.length ?? 0}건</span>
          <span>요청 {formatDateTime(item.requestedAt)}</span>
          {item.respondedAt && <span>처리 {formatDateTime(item.respondedAt)}</span>}
        </div>
      </div>
      {canRespond && (
        <div className="transfer-actions">
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => onRespond(item, false)}>
            거절
          </button>
          <button type="button" className="btn-primary btn-inline" disabled={busy} onClick={() => onRespond(item, true)}>
            수락
          </button>
        </div>
      )}
    </li>
  );
}

export default function TransferPage() {
  const liveRevision = useLiveRevision(['transfers', 'groups', 'tasks']);
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { groupId, currentGroup } = useGroup();
  const personal=Boolean(currentGroup?.personal||currentGroup?.personalWorkspace||currentGroup?.workspaceType==='PERSONAL');
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('received');
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  // 그룹 전환 직후 이전 그룹 응답이 늦게 도착해 덮어쓰지 않도록 마지막 요청만 반영
  const requestSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    if(personal){setTransfers([]);setLoading(false);setError(null);return;}
    setLoading(true);
    setError(null);
    try {
      const list = (await fetchTransfers(groupId, user.userId, tab === 'received' ? 'incoming' : 'outgoing')) ?? [];
      if (seq === requestSeq.current) setTransfers(list);
    } catch (e) {
      if (seq !== requestSeq.current) return;
      setTransfers([]);
      setError(errorMessage(e, '이관 요청 목록을 불러오지 못했습니다.'));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [groupId, user.userId, personal, liveRevision, tab]);

  useEffect(() => {
    setActionError(null);
    setModalOpen(false);
  }, [groupId]);
  useEffect(() => { load(); }, [load]);

  const received = useMemo(() => transfers.filter((t) => t.recipientUserId === user.userId), [transfers, user.userId]);
  const sent = useMemo(() => transfers.filter((t) => t.senderUserId === user.userId), [transfers, user.userId]);
  const pendingReceived = received.filter((t) => t.status === TRANSFER_STATUS.PENDING).length;
  const list = tab === 'received' ? received : sent;
  useEffect(() => {
    const id=params.get('request');const request=transfers.find(t=>String(t.id)===id);
    if(request)setTab(Number(request.recipientUserId)===Number(user.userId)?'received':'sent');
  },[params,transfers,user.userId]);
  useEffect(()=>{if(!loading&&params.get('request'))document.getElementById(`transfer-${params.get('request')}`)?.scrollIntoView({block:'center'});},[tab,loading,params]);

  const onRespond = async (item, accept) => {
    const message = accept
      ? `${item.senderName}님의 업무 ${item.taskIds?.length ?? 0}건을 수락할까요?`
      : `${item.senderName}님의 이관 요청을 거절할까요?`;
    if (!window.confirm(message)) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      await (accept ? acceptTransfer : rejectTransfer)(groupId, item.id, user.userId);
      await load();
    } catch (e) {
      setActionError(errorMessage(e, accept ? '이관 요청을 수락하지 못했습니다.' : '이관 요청을 거절하지 못했습니다.'));
    } finally {
      setBusyId(null);
    }
  };

  let content;
  if (error) content = <ErrorBlock message={error} onRetry={load} />;
  else if (loading) content = <SkeletonTable rows={4} columns={3} />;
  else if (list.length === 0)
    content = (
      <div className="table-empty">{tab === 'received' ? '받은 이관 요청이 없습니다.' : '보낸 이관 요청이 없습니다.'}</div>
    );
  else
    content = (
      <ul className="transfer-list">
        {list.map((item) => (
          <TransferItem
            key={item.id}
            item={item}
            canRespond={item.status === TRANSFER_STATUS.PENDING && item.recipientUserId === user.userId}
            busy={busyId === item.id}
            onRespond={onRespond}
          />
        ))}
      </ul>
    );

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">이관 요청</h2>
          <button type="button" className="btn-primary btn-inline" disabled={personal} onClick={() => setModalOpen(true)}>
            <IconPlus size={16} />새 이관 요청
          </button>
        </div>
        {personal&&<p className="panel-notice">팀 그룹을 선택하면 업무를 이관할 수 있습니다.</p>}
        <div className="tabs">
          <button
            type="button"
            className={`tab${tab === 'received' ? ' active' : ''}`}
            onClick={() => setTab('received')}
          >
            받은 요청 {pendingReceived > 0 && <span className="tab-badge">{pendingReceived}</span>}
          </button>
          <button type="button" className={`tab${tab === 'sent' ? ' active' : ''}`} onClick={() => setTab('sent')}>
            보낸 요청
          </button>
        </div>
        {actionError && <p className="form-error panel-error">{actionError}</p>}
        {content}
      </section>

      {modalOpen && (
        <NewTransferModal
          groupId={groupId}
          user={user}
          onClose={() => setModalOpen(false)}
          onCreated={() => {
            setModalOpen(false);
            setTab('sent');
            load();
          }}
        />
      )}
    </>
  );
}
