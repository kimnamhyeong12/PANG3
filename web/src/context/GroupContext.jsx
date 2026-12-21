import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, errorMessage } from '../api/client.js';
import useLiveRevision from '../components/useLiveRevision.js';
import { useAuth } from './AuthContext.jsx';
import { chooseWorkspace, readWorkspace, saveWorkspace } from '../utils/workspaceSelection.js';

const GroupContext = createContext(null);

export function GroupProvider({ children }) {
  const liveRevision = useLiveRevision(['groups']);
  const { user, loading: authLoading } = useAuth();
  const [groups, setGroups] = useState([]);
  const [groupId, setGroupIdState] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const loadedOnceRef = useRef(false);
  const accountRef = useRef(user?.userId);
  const requestRef = useRef(0);
  accountRef.current = user?.userId;

  const setGroupId = useCallback((nextId) => {
    saveWorkspace(localStorage, user?.userId, nextId);
    setGroupIdState(nextId);
  }, [user?.userId]);

  // GET /api/groups/user/{userId} → [{ groupId, groupName, personal, memberCount, regionSido, regionSigungu, ... }]
  // 팀 그룹과 1인 개인 업무공간(personal: true)을 모두 다룬다.
  // 개인 업무공간은 항상 목록 맨 끝에 오도록 백엔드에서 정렬해서 내려준다.
  // 최초 로드만 전체 화면 로딩/에러로 막고, 이후 reload(지역 변경 후 등)는 화면을 유지한 채 백그라운드로 갱신한다.
  const reload = useCallback(async () => {
    if (!user) return;
    const account = user.userId;
    const request = ++requestRef.current;
    const current = () => accountRef.current === account && requestRef.current === request;
    const initial = !loadedOnceRef.current;
    if (initial) setLoading(true);
    setError(null);
    try {
      const list = await api.get(`/api/groups/user/${user.userId}`);
      if (!current()) return;
      const available = list ?? [];
      const selected = chooseWorkspace(available, readWorkspace(localStorage, account));
      saveWorkspace(localStorage, account, selected);
      setGroupIdState(selected);
      setGroups(available);
      loadedOnceRef.current = true;
    } catch (e) {
      if (!current()) return;
      if (initial) setError(errorMessage(e, '그룹 정보를 불러오지 못했습니다.'));
      else console.warn('[group] 그룹 목록 갱신 실패', e);
    } finally {
      if (current()) {
        if (initial) setLoading(false);
        setLoaded(true);
      }
    }
  }, [user]);

  useEffect(() => {
    loadedOnceRef.current = false;
    setGroupIdState(null);
    setGroups([]); setLoaded(false); setLoading(Boolean(user));
  }, [user?.userId]);

  useEffect(() => {
    if (user) {
      reload();
    } else if (!authLoading) {
      requestRef.current++;
      setLoading(false);
      // 로그인 복원 중(새로고침 직후)에는 user 가 잠깐 null 이므로 저장된 그룹을 지우지 않는다.
      setGroups([]);
      setLoaded(false);
      loadedOnceRef.current = false;
      setGroupIdState(null);
    }
  }, [user, authLoading, reload, setGroupId, liveRevision]);

  const currentGroup = groups.find((g) => g.groupId === groupId) ?? null;

  const value = useMemo(
    () => ({ groups, groupId, currentGroup, setGroupId, loading, loaded, error, reload }),
    [groups, groupId, currentGroup, setGroupId, loading, loaded, error, reload]
  );
  return <GroupContext.Provider value={value}>{children}</GroupContext.Provider>;
}

export function useGroup() {
  return useContext(GroupContext);
}
