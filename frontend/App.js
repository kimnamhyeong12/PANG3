import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Keyboard,
  Linking,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  ToastAndroid,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { apiFetch as fetch, session, subscribeAuthExpired, liveSync } from './utils/auth';
import { API_BASE_URL } from './utils/api';

import AppErrorBoundary from './components/AppErrorBoundary';
import AppGuideHost from './components/AppGuideHost';
import SubscriptionIntroHost from './components/SubscriptionIntroHost';
import LocalReportHost from './components/LocalReportHost';
import { CustomAlertHost, showAlert } from './components/CustomAlert';
import { colors } from './constants/design';
import { endRouteSession, wasRouteSessionEnded, getInstallInviteToken, acknowledgeInstallInviteToken } from './modules/kakao-navigation';
import AssignmentScreen from './screens/AssignmentScreen';
import DashboardScreen from './screens/DashboardScreen';
import DownloadScreen from './screens/DownloadScreen';
import FieldActionScreen from './screens/FieldActionScreen';
import GroupCreateScreen from './screens/GroupCreateScreen';
import GroupInviteDialog from './components/GroupInviteDialog';
import { pendingGroupInvite } from './utils/pendingGroupInvite';
import GroupReportsScreen from './screens/GroupReportsScreen';
import GroupScreen from './screens/GroupScreen';
import GroupSettingsScreen from './screens/GroupSettingsScreen';
import GroupWorkspaceScreen from './screens/GroupWorkspaceScreen';
import ProjectScreen from './screens/ProjectScreen';
import CompiledReportViewScreen from './screens/CompiledReportViewScreen';
import LoginScreen from './screens/LoginScreen';
import MapScreen from './screens/MapScreen';
import PersonalWorkspaceScreen from './screens/PersonalWorkspaceScreen';
import RegisterScreen from './screens/RegisterScreen';
import SocialSignupScreen from './screens/SocialSignupScreen';
import ReportListScreen from './screens/ReportListScreen';
import SettingsScreen from './screens/SettingsScreen';
import TransferScreen from './screens/TransferScreen';
import WorkStatusScreen from './screens/WorkStatusScreen';
import {
  NOTIFICATION_TYPES,
  addNotificationReceivedListener,
  addNotificationResponseListener,
  checkNotificationPermission,
  clearLastNotificationResponse,
  getLastNotificationResponse,
  stopRouteNotification,
  syncPushTokenForUser,
  unregisterPushTokenForUser,
} from './services/notificationService';
import { groupApi } from './utils/groupApi';
import { ROOT_SCREENS, createExitConfirmation, navigationHistory } from './utils/navigation';
import { locationKey, numberVisits, restoreRouteSession } from './utils/routeSession';
import { consumeScreenBack, useBackSwipe } from './utils/screenBack';
import { assignmentKey, splitWorkPlan } from './utils/workPlan';

const isPersonalGroup = (group) =>
  Boolean(
    group?.personalWorkspace ||
    group?.personal ||
    group?.workspaceType === 'PERSONAL'
  );

const getLocalDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getScheduledDateKey = (item) => {
  const value =
    item?.scheduledDate ??
    item?.scheduled_date ??
    item?.workDate ??
    item?.work_date;
  return value ? String(value).slice(0, 10) : '';
};

const isTodayWork = (item) => {
  const scheduledDate = getScheduledDateKey(item);
  // scheduledDate 도입 전 데이터는 기존 workDate를 배치일로 사용한다.
  return !scheduledDate || scheduledDate === getLocalDateKey();
};

export default function App() {
  return <AppErrorBoundary><AppGuideHost>{onShowGuide => <AppContent onShowGuide={onShowGuide} />}</AppGuideHost></AppErrorBoundary>;
}

function AppContent({ onShowGuide }) {
  const [screen, setScreen] = useState('login');
  const [groupHomeTab, setGroupHomeTab] = useState('groups');
  const exitConfirmation = useRef(createExitConfirmation());
  const keyboardVisibleRef = useRef(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => { keyboardVisibleRef.current = true; exitConfirmation.current.reset(); });
    const hide = Keyboard.addListener('keyboardDidHide', () => { keyboardVisibleRef.current = false; });
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => { exitConfirmation.current.reset(); }, [screen, groupHomeTab]);
  useEffect(() => { if (!['groupWorkspace', 'download', 'fieldAction', 'reportPreview'].includes(screen)) setGroupWorkspaceBehind(false); }, [screen]);
  const [authLoading, setAuthLoading] = useState(true);
  const [pendingSocialUser, setPendingSocialUser] = useState(null);
  const [authError, setAuthError] = useState('');
  const [mapRecordReturn, setMapRecordReturn] = useState(null);
  const [reportSelections, setReportSelections] = useState({});
  const [groupWorkspaceTab, setGroupWorkspaceTab] = useState('dashboard');
  // H5: 그룹 '건별 보고서'에서 보고서를 열거나 수정하는 동안 그룹 화면을 숨겨 두고 유지 (거르기·열어 둔 폴더 유지)
  const [groupWorkspaceBehind, setGroupWorkspaceBehind] = useState(false);
  const [openedProject, setOpenedProject] = useState(null);
  const rememberProjectReportView = useCallback(reportView => {
    setOpenedProject(current => current && current.reportView !== reportView ? { ...current, reportView } : current);
  }, []);
  const [openedCompiledReport, setOpenedCompiledReport] = useState(null);
  // 건별 보고서 미리보기 (HTML, 파일 받기 없음): { progressId, title }
  const [previewReport, setPreviewReport] = useState(null);
  const [personalWorkspaceTab, setPersonalWorkspaceTab] = useState('dashboard');
  const [mapInitialized, setMapInitialized] = useState(false);
  const [selectedDong, setSelectedDong] = useState(null);
  const selectedDongDayRef = useRef(getLocalDateKey());
  const selectedDongVersionRef = useRef(0);
  const [transferTargetMember, setTransferTargetMember] = useState(null);
  const handledNotificationRef = useRef(null);

  useEffect(() => {
    let active = true;
    const version = selectedDongVersionRef.current;
    AsyncStorage.getItem('pang3:selectedDong')
      .then((value) => {
        if (!active || version !== selectedDongVersionRef.current || !value) return;
        try {
          const parsed = JSON.parse(value);
          if (parsed?.day === getLocalDateKey() && parsed?.feature?.type === 'Feature') {
            selectedDongDayRef.current = parsed.day;
            setSelectedDong(parsed.feature);
          } else {
            AsyncStorage.removeItem('pang3:selectedDong').catch(() => {});
          }
        } catch {}
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const updateSelectedDong = useCallback((feature) => {
    if (!feature) return;
    const day = getLocalDateKey();
    selectedDongVersionRef.current += 1;
    selectedDongDayRef.current = day;
    setSelectedDong(feature);
    AsyncStorage.setItem('pang3:selectedDong', JSON.stringify({ day, feature })).catch(() => {});
  }, []);
  const [calendarDayKey, setCalendarDayKey] = useState(getLocalDateKey());
  useEffect(() => {
    if (selectedDongDayRef.current === calendarDayKey) return;
    selectedDongVersionRef.current += 1;
    selectedDongDayRef.current = calendarDayKey;
    setSelectedDong(null);
    AsyncStorage.removeItem('pang3:selectedDong').catch(() => {});
  }, [calendarDayKey]);
  const [mapSearchVisible, setMapSearchVisible] = useState(false);
  const [user, setUser] = useState(null);
  const [inviteToken, setInviteToken] = useState(null);
  const pendingInvite = useRef(null);
  const [webNavigationRequest, setWebNavigationRequest] = useState(null);
  const navigationHandoffSeen = useRef(null);
  useEffect(() => {
    navigationHandoffSeen.current = null;
    setWebNavigationRequest(null);
  }, [user?.userId]);
  useEffect(() => {
    const pending = pendingGroupInvite({ storage: AsyncStorage, onChange: setInviteToken,
      readInstallToken: getInstallInviteToken, acknowledgeInstallToken: acknowledgeInstallInviteToken });
    pendingInvite.current = pending;
    const subscription = Linking.addEventListener('url', event => pending.receive(event.url));
    pending.restore(Linking.getInitialURL()).catch(() => {});
    return () => { pending.dispose(); subscription.remove(); };
  }, []);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [actionType, setActionType] = useState(null);

  const [routeLocations, setRouteLocations] = useState([]);
  const [downloadInfo, setDownloadInfo] = useState(null);

  const [roadPath, setRoadPath] = useState([]);
  const [routeSegments, setRouteSegments] = useState([]);
  const [currentSegmentIndex, setCurrentSegmentIndex] = useState(0);
  const [optimized, setOptimized] = useState(false);
  const [isGuiding, setIsGuiding] = useState(false);
  const [totalDuration, setTotalDuration] = useState(null);
  const [panelOpen, setPanelOpen] = useState(true);

  const historyRef = useRef([]);
  const screenRef = useRef('login');
  const workspaceLoadIdRef = useRef(0);

  const [todayLocationsLoaded, setTodayLocationsLoaded] = useState(false);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [routeResumeToken, setRouteResumeToken] = useState(0);
  const routeSaveQueueRef = useRef(Promise.resolve());
  const loadedWorkspaceKeyRef = useRef(null);
  const [pendingWork, setPendingWork] = useState([]);
  const planBusyRef = useRef(false);
  const workPlanRef = useRef({ rows: [], choices: {}, key: null });
  const currentRouteRef = useRef(null);
  currentRouteRef.current = { visitOrderVersion: routeLocations.every((row) => row.visitOrderVersion === 2) ? 2 : null, day: calendarDayKey, order: routeLocations.map(locationKey), visitNumbers: Object.fromEntries(routeLocations.map((row) => [locationKey(row), row.markerNumber])), locations: routeLocations, routeSegments, currentSegmentIndex, optimized, isGuiding };

  // 앱을 자정 넘겨 계속 켜둔 경우에도 오늘 업무/미처리 업무 기준을 자동 갱신한다.
  useEffect(() => {
    const timer = setInterval(() => {
      const nextDayKey = getLocalDateKey();
      setCalendarDayKey((prev) => (prev === nextDayKey ? prev : nextDayKey));
    }, 60 * 1000);

    return () => clearInterval(timer);
  }, []);

  const WORKSPACE_LOCATIONS_KEY_PREFIX = 'pang3_workspace_locations';

  const [activeGroup, setActiveGroup] = useState(null);
  const [availableGroups, setAvailableGroups] = useState([]);
  const [groupAssignments, setGroupAssignments] = useState([]);
  const [teamLocations, setTeamLocations] = useState([]);
  const leaderMapMarkers = useMemo(() => {
    if (activeGroup?.role !== 'LEADER' || isPersonalGroup(activeGroup)) return [];
    const assignedIds = new Set(groupAssignments.map((item) => String(item.taskId)));
    return teamLocations.filter((item) => String(item.createdByUserId) === String(user?.userId) &&
      getScheduledDateKey(item) === calendarDayKey &&
      !assignedIds.has(String(item.id ?? item.taskId ?? item.task_id)));
  }, [activeGroup, teamLocations, groupAssignments, user?.userId, calendarDayKey]);

  // 팀 방문지 지도는 개인 지도와 경로 상태를 완전히 분리한다.
  // 그룹 화면에서 팀 방문지 관리를 열어도 개인 경로가 사라지지 않는다.
  const [teamRoadPath, setTeamRoadPath] = useState([]);
  const [teamRouteSegments, setTeamRouteSegments] = useState([]);
  const [teamCurrentSegmentIndex, setTeamCurrentSegmentIndex] = useState(0);
  const [teamOptimized, setTeamOptimized] = useState(false);
  const [teamIsGuiding, setTeamIsGuiding] = useState(false);
  const [teamTotalDuration, setTeamTotalDuration] = useState(null);
  const [teamPanelOpen, setTeamPanelOpen] = useState(true);
  const [teamRouteResumeToken, setTeamRouteResumeToken] = useState(0);
  const teamLoadedKeyRef = useRef(null);
  const teamLoadIdRef = useRef(0);
  const teamSaveQueueRef = useRef(Promise.resolve());
  const teamSessionRef = useRef(null);
  teamSessionRef.current = {
    visitOrderVersion: teamLocations.every((row) => row.visitOrderVersion === 2) ? 2 : null,
    day: calendarDayKey, order: teamLocations.map(locationKey),
    visitNumbers: Object.fromEntries(teamLocations.map((row) => [locationKey(row), row.markerNumber])),
    locations: teamLocations, routeSegments: teamRouteSegments,
    currentSegmentIndex: teamCurrentSegmentIndex, optimized: teamOptimized, isGuiding: teamIsGuiding,
  };

  const selectActiveGroup = useCallback(async (group, targetUser = user) => {
    if (targetUser?.userId === user?.userId && group?.groupId === activeGroup?.groupId) {
      setActiveGroup(group || null);
      return;
    }
    setActiveGroup(group || null);
    selectedDongVersionRef.current += 1;
    selectedDongDayRef.current = getLocalDateKey();
    setSelectedDong(null);
    AsyncStorage.removeItem('pang3:selectedDong').catch(() => {});
    setGroupAssignments([]);
    setTodayLocationsLoaded(false);
    setRouteLocations([]);
    setPendingWork([]);
    setRouteSegments([]);
    setRoadPath([]);
    setCurrentSegmentIndex(0);
    setOptimized(false);
    setIsGuiding(false);

    if (targetUser?.userId) {
      try {
        await AsyncStorage.setItem(
          `pang3_active_group_${targetUser.userId}`,
          group?.groupId ? String(group.groupId) : ''
        );
      } catch (error) {
        console.log('현재 그룹 저장 실패:', error);
      }
    }
  }, [user, activeGroup?.groupId]);

  const restoreActiveGroup = useCallback(async (loginUser) => {
    if (!loginUser?.userId) return;

    try {
      const groups = await groupApi(`/api/groups/user/${loginUser.userId}`);

      const groupList = Array.isArray(groups) ? groups : [];
      setAvailableGroups(groupList);
      const savedGroupId = await AsyncStorage.getItem(`pang3_active_group_${loginUser.userId}`);
      const selected = groupList.find((group) => String(group.groupId) === savedGroupId) || groupList.find(isPersonalGroup) || groupList[0] || null;

      setActiveGroup(selected);

      await AsyncStorage.setItem(
        `pang3_active_group_${loginUser.userId}`,
        selected?.groupId ? String(selected.groupId) : ''
      );
    } catch (error) {
      console.log('현재 그룹 복원 실패:', error);
      setAvailableGroups([]);
      setActiveGroup(null);
    } finally {
      setWorkspaceReady(true);
    }
  }, []);

  const navigationGuardRef = useRef(null);
  const navigationBusyRef = useRef(false);
  const navigationRequestRef = useRef(0);
  const registerNavigationGuard = useCallback((guard) => {
    navigationGuardRef.current = guard;
    return () => { if (navigationGuardRef.current === guard) navigationGuardRef.current = null; };
  }, []);
  const navigateSafely = async (move, bypass = false) => {
    if (navigationBusyRef.current && !bypass) return;
    const request = ++navigationRequestRef.current;
    navigationBusyRef.current = true;
    try {
      if (!bypass && screenRef.current === 'fieldAction' && navigationGuardRef.current && !await navigationGuardRef.current()) return;
      if (request !== navigationRequestRef.current) return;
      move();
    } finally { if (request === navigationRequestRef.current) navigationBusyRef.current = false; }
  };
  const go = (next, options = {}) => navigateSafely(() => {
    exitConfirmation.current.reset();
    if (next === 'main' || next === 'dashboard') { setGroupHomeTab('dashboard'); next = 'groupHome'; }
    if (next === screenRef.current) return;

    if (next === 'mapDirect') {
      setMapInitialized(true);
    }

    historyRef.current = navigationHistory(historyRef.current, screenRef.current, next, options.replace);

    screenRef.current = next;
    setScreen(next);
  }, options.bypass);

  const goBack = (fallback = 'mapDirect', options = {}) => navigateSafely(() => {
    if (keyboardVisibleRef.current) { Keyboard.dismiss(); exitConfirmation.current.reset(); return; }
    if (consumeScreenBack()) { exitConfirmation.current.reset(); return; }
    if (ROOT_SCREENS.has(screenRef.current)) {
      if (Platform.OS === 'android') {
        if (exitConfirmation.current.press()) BackHandler.exitApp();
        else ToastAndroid.show('뒤로가기를 한 번 더 누르면 종료됩니다.', ToastAndroid.SHORT);
      }
      return;
    }
    exitConfirmation.current.reset();
    const previous = historyRef.current.pop();
    const next = previous || fallback;

    screenRef.current = next;
    setScreen(next);
  }, options.bypass);

  const workspaceCacheKey = useCallback((targetUser = user, group = activeGroup) => {
    if (!targetUser?.userId) return null;
    return `${WORKSPACE_LOCATIONS_KEY_PREFIX}_${targetUser.userId}_${isPersonalGroup(group) ? 'personal' : `group_${group?.groupId || 'none'}`}`;
  }, [user?.userId, activeGroup]);

  const loadWorkspaceLocations = useCallback(async () => {
    const requestId = ++workspaceLoadIdRef.current;

    if (!user?.userId || !workspaceReady || !activeGroup?.groupId) {
      setRouteLocations([]);
      setTodayLocationsLoaded(false);
      return;
    }

    const cacheKey = workspaceCacheKey();
    const personalGroupId = availableGroups.find(isPersonalGroup)?.groupId;
    const legacyPersonalKey = isPersonalGroup(activeGroup) && personalGroupId
      ? `${WORKSPACE_LOCATIONS_KEY_PREFIX}_${user.userId}_group_${personalGroupId}`
      : null;
    setTodayLocationsLoaded(false);
    const restoreRows = async (rows, legacyRows = []) => {
      await routeSaveQueueRef.current;
      let session = null;
      try {
        const saved = await AsyncStorage.getItem(`${cacheKey}_route`) ||
          (legacyPersonalKey ? await AsyncStorage.getItem(`${legacyPersonalKey}_route`) : null);
        session = loadedWorkspaceKeyRef.current === cacheKey ? currentRouteRef.current : saved ? JSON.parse(saved) : null;
      } catch (error) {
        console.log('저장 경로 복원 실패:', error);
      }
      if (requestId !== workspaceLoadIdRef.current) return;
      const newPlan = await AsyncStorage.getItem(`${cacheKey}_work_plan`);
      const savedPlan = newPlan || (legacyPersonalKey ? await AsyncStorage.getItem(`${legacyPersonalKey}_work_plan`) : null);
      if (!newPlan && savedPlan) await AsyncStorage.setItem(`${cacheKey}_work_plan`, savedPlan);
      if (requestId !== workspaceLoadIdRef.current) return;
      const choices = savedPlan ? JSON.parse(savedPlan) : {};
      // A refresh may overlap optimization or guidance. Use the latest in-memory
      // session after storage reads rather than overwriting it with an older snapshot.
      if (loadedWorkspaceKeyRef.current === cacheKey) session = currentRouteRef.current;
      const personalWorkspace = true;
      const plan = splitWorkPlan(rows, choices, calendarDayKey, savedPlan ? [] : legacyRows,
        { autoAddToday: personalWorkspace });
      plan.map = numberVisits(plan.map, session?.visitNumbers || Object.fromEntries((session?.order || []).map((id, index) => [id, index + 1])), { visitOrderVersion: session?.visitOrderVersion });
      // Personal visits scheduled for today go straight onto their owner's map.
      const autoAdded = personalWorkspace
        ? plan.map.filter((row) => row.status !== 'complete' && !choices[assignmentKey(row)])
        : [];
      autoAdded.forEach((row) => { choices[assignmentKey(row)] = calendarDayKey; });
      // Persist migration once; team assignments still need an explicit decision.
      if (!savedPlan) {
        plan.map.filter((row) => row.status !== 'complete').forEach((row) => { choices[assignmentKey(row)] = calendarDayKey; });
      }
      if (!savedPlan || autoAdded.length) {
        await AsyncStorage.setItem(`${cacheKey}_work_plan`, JSON.stringify(choices));
      }
      workPlanRef.current = { rows, choices, key: cacheKey };
      setPendingWork(plan.pending);
      const sameMap = loadedWorkspaceKeyRef.current === cacheKey &&
        JSON.stringify(plan.map.map((row) => [locationKey(row), row.status, Number(row.lat), Number(row.lng), row.detailAddress, row.roadAddress, row.assigneeUserId, row.reportName]).sort()) ===
        JSON.stringify((currentRouteRef.current.locations || []).map((row) => [locationKey(row), row.status, Number(row.lat), Number(row.lng), row.detailAddress, row.roadAddress, row.assigneeUserId, row.reportName]).sort());
      if (sameMap && !wasRouteSessionEnded() && (session?.routeSegments?.length || 0) <= plan.map.filter((row) => row.status !== 'complete').length) return;
      const restored = restoreRouteSession(plan.map, session, calendarDayKey, { singleDestinationOnly: true, explicitlyEnded: wasRouteSessionEnded() });
      setRouteLocations(restored?.locations || plan.map);
      setRouteSegments(restored?.segments || []);
      setRoadPath(restored?.segments.slice(restored.currentSegmentIndex).flatMap((segment) => segment?.path || []) || []);
      setCurrentSegmentIndex(restored?.currentSegmentIndex || 0);
      setOptimized(restored?.optimized || false);
      setIsGuiding(restored?.isGuiding || false);
      setTotalDuration(null);
      setRouteResumeToken((value) => value + 1);
    };

    try {
      const path = `/api/groups/${encodeURIComponent(activeGroup.groupId)}/assignments/mine?userId=${encodeURIComponent(user.userId)}`;
      const data = await groupApi(path);
      const rows = (Array.isArray(data) ? data : []).map((item) => ({
        ...item,
        id: item.id ?? item.taskId ?? item.locationId ?? item.task_id,
        task: item.task ?? item.taskCategory ?? item.task_category ?? '',
        status: item.status ?? item.taskStatus ?? item.task_status ?? 'pending',
        lat: item.lat ?? item.latitude,
        lng: item.lng ?? item.longitude,
        createdAt: item.createdAt ?? item.created_at ?? null,
        workDate: item.workDate ?? item.work_date ?? null,
        scheduledDate:
          item.scheduledDate ??
          item.scheduled_date ??
          item.workDate ??
          item.work_date ??
          null,
      }));
      if (requestId !== workspaceLoadIdRef.current) return;
      const previous = cacheKey ? await AsyncStorage.getItem(cacheKey) ||
        (legacyPersonalKey ? await AsyncStorage.getItem(legacyPersonalKey) : null) : null;
      await restoreRows(rows, previous ? JSON.parse(previous) : []);

      if (cacheKey) {
        await AsyncStorage.setItem(`${cacheKey}_all_work`, JSON.stringify(rows));
      }
    } catch (error) {
      console.log('현재 작업공간 방문지 조회 실패:', error);

      // 네트워크가 잠시 끊겼을 때만 마지막 DB 조회 결과를 임시로 보여준다.
      try {
        const cached = cacheKey ? await AsyncStorage.getItem(`${cacheKey}_all_work`) ||
          (legacyPersonalKey ? await AsyncStorage.getItem(`${legacyPersonalKey}_all_work`) : null) ||
          await AsyncStorage.getItem(cacheKey) ||
          (legacyPersonalKey ? await AsyncStorage.getItem(legacyPersonalKey) : null) : null;
        const parsed = cached ? JSON.parse(cached) : [];
        if (requestId !== workspaceLoadIdRef.current) return;
        await restoreRows(
          Array.isArray(parsed) ? parsed : [], Array.isArray(parsed) ? parsed.filter(isTodayWork) : []
        );
      } catch {
        if (requestId !== workspaceLoadIdRef.current) return;
        setRouteLocations([]);
      }
    } finally {
      if (requestId === workspaceLoadIdRef.current) {
        loadedWorkspaceKeyRef.current = cacheKey;
        setTodayLocationsLoaded(true);
      }
    }
  }, [user?.userId, activeGroup?.groupId, availableGroups, workspaceCacheKey, calendarDayKey, workspaceReady]);

  const addWorkToMap = async (items) => {
    if (planBusyRef.current) return false;
    planBusyRef.current = true;
    try {
      const key = workspaceCacheKey();
      if (!key) return false;
      if (workPlanRef.current.key !== key) await loadWorkspaceLocations();
      if (workPlanRef.current.key !== key || workspaceCacheKey() !== key) return false;
      const { rows, choices } = workPlanRef.current;
      const selectedIds = [...new Set(items.filter(row => row.status !== 'complete').map(row => Number(row.taskId ?? row.id)))];
      if (!selectedIds.length) return false;
      const currentIds = new Set((currentRouteRef.current.locations || []).map(row => Number(row.taskId ?? row.id)));
      const additions = selectedIds.filter(id => !currentIds.has(id)).length;
      if (currentIds.size + additions > 10)
        throw new Error(`하루 방문지는 최대 10개입니다. 현재 ${currentIds.size}개가 있어 최대 ${Math.max(0, 10 - currentIds.size)}개까지 추가할 수 있습니다.`);
      const response = await fetch(`${API_BASE_URL}/api/locations/schedule`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ taskIds: selectedIds }),
      });
      const scheduled = await response.json();
      if (!response.ok) throw new Error(scheduled?.message || '오늘 방문지에 추가하지 못했습니다.');
      if (workPlanRef.current.key !== key || workspaceCacheKey() !== key) return false;
      const updated = { ...choices };
      items.filter((row) => row.status !== 'complete').forEach((row) => {
        updated[assignmentKey(row)] = calendarDayKey;
      });
      await AsyncStorage.setItem(`${key}_work_plan`, JSON.stringify(updated));
      if (workPlanRef.current.key !== key) return false;
      workPlanRef.current = { rows, choices: updated, key };
      await loadWorkspaceLocations();
      return true;
    } catch (error) {
      showAlert('업무 추가 실패', error.message || '업무 선택을 저장하지 못했습니다. 다시 시도하세요.');
      return false;
    } finally {
      planBusyRef.current = false;
    }
  };

  useEffect(() => {
    loadWorkspaceLocations();
  }, [loadWorkspaceLocations]);

  useEffect(() => {
    if (!workspaceReady) return;
    const cacheKey = workspaceCacheKey();
    if (!cacheKey || loadedWorkspaceKeyRef.current !== cacheKey) return;

    AsyncStorage.setItem(cacheKey, JSON.stringify(routeLocations)).catch((error) => {
      console.log('작업공간 방문지 캐시 저장 실패:', error);
    });
  }, [routeLocations, todayLocationsLoaded, workspaceCacheKey, workspaceReady]);

  useEffect(() => {
    if (!workspaceReady) return;
    const cacheKey = workspaceCacheKey();
    if (!cacheKey || loadedWorkspaceKeyRef.current !== cacheKey) return;
    const session = JSON.stringify({
      day: calendarDayKey,
      visitOrderVersion: routeLocations.every((row) => row.visitOrderVersion === 2) ? 2 : null,
      order: routeLocations.map(locationKey),
      visitNumbers: Object.fromEntries(routeLocations.map((row) => [locationKey(row), row.markerNumber])),
      routeSegments, currentSegmentIndex, optimized, isGuiding,
    });
    routeSaveQueueRef.current = routeSaveQueueRef.current
      .then(() => AsyncStorage.setItem(`${cacheKey}_route`, session))
      .catch((error) => console.log('진행 경로 저장 실패:', error));
  }, [routeLocations, routeSegments, currentSegmentIndex, optimized, isGuiding, todayLocationsLoaded, workspaceCacheKey, calendarDayKey, workspaceReady]);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return undefined;
    }

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        // 보고서 작성 화면은 자체 이탈 확인이 변경 내용을 보호한다.
        if (screen === 'fieldAction' || screen === 'socialProfile') {
          return false;
        }

        goBack(
          screen === 'register'
            ? 'login'
            : 'main'
        );

        return true;
      }
    );

    return () => subscription.remove();
  }, [screen]);

  const swipeBackHandlers = useBackSwipe(() => goBack('main'), screen !== 'login');

  const refreshGroupAssignments = useCallback(async () => {
    if (
      !activeGroup?.groupId ||
      !user?.userId
    ) {
      setGroupAssignments([]);
      return;
    }

    try {
      const path = `/api/locations/group/${activeGroup.groupId}?userId=${user.userId}`;
      const data = await groupApi(
        path
      );

      setGroupAssignments(
        Array.isArray(data)
          ? data
          : []
      );
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.log(
        '그룹 담당자 조회 실패:',
        error.message
      );

      setGroupAssignments([]);
      return null;
    }
  }, [
    activeGroup?.groupId,
    user?.userId,
  ]);

  const refreshAvailableGroups = useCallback(async () => {
    if (!user?.userId) {
      setAvailableGroups([]);
      return [];
    }

    try {
      const data = await groupApi(`/api/groups/user/${user.userId}`);
      const groups = Array.isArray(data) ? data : [];
      setAvailableGroups(groups);
      return groups;
    } catch (error) {
      console.log('업무공간 목록 조회 실패:', error.message);
      return [];
    }
  }, [user?.userId]);

  const rememberAvailableGroup = useCallback((group) => {
    if (!group?.groupId) return;
    setAvailableGroups((prev) => [
      group,
      ...prev.filter((item) => Number(item.groupId) !== Number(group.groupId)),
    ]);
  }, []);

  const loadTeamLocations = useCallback(async (group = activeGroup, sharedAssignments = null) => {
    const requestId = ++teamLoadIdRef.current;
    if (!group?.groupId || !user?.userId) {
      setTeamLocations([]);
      return;
    }

    const key = `${workspaceCacheKey(user, group)}_team_route`;
    const applyTeamRows = async (rows) => {
      await teamSaveQueueRef.current;
      const saved = await AsyncStorage.getItem(key);
      if (requestId !== teamLoadIdRef.current) return;
      let session = teamLoadedKeyRef.current === key ? teamSessionRef.current : saved ? JSON.parse(saved) : null;
      const numbered = numberVisits(rows, session?.visitNumbers || Object.fromEntries((session?.order || []).map((id, index) => [id, index + 1])), { visitOrderVersion: session?.visitOrderVersion });
      const sameMap = teamLoadedKeyRef.current === key &&
        JSON.stringify(numbered.map((row) => [locationKey(row), row.status, Number(row.lat), Number(row.lng), row.detailAddress, row.roadAddress, row.assigneeUserId, row.reportName]).sort()) ===
        JSON.stringify((teamSessionRef.current.locations || []).map((row) => [locationKey(row), row.status, Number(row.lat), Number(row.lng), row.detailAddress, row.roadAddress, row.assigneeUserId, row.reportName]).sort());
      if (sameMap && !wasRouteSessionEnded() && (session?.routeSegments?.length || 0) <= numbered.filter((row) => row.status !== 'complete').length) return;
      const restored = restoreRouteSession(numbered, session, calendarDayKey, { singleDestinationOnly: true, explicitlyEnded: wasRouteSessionEnded() });
      setTeamLocations(restored?.locations || numbered);
      setTeamRouteSegments(restored?.segments || []);
      setTeamRoadPath(restored?.segments.slice(restored.currentSegmentIndex).flatMap((segment) => segment?.path || []) || []);
      setTeamCurrentSegmentIndex(restored?.currentSegmentIndex || 0);
      setTeamOptimized(restored?.optimized || false);
      setTeamIsGuiding(restored?.isGuiding || false);
      setTeamTotalDuration(null);
      teamLoadedKeyRef.current = key;
      setTeamRouteResumeToken((value) => value + 1);
    };

    try {
      const data = sharedAssignments
        ? await sharedAssignments
        : await groupApi(`/api/locations/group/${group.groupId}?userId=${user.userId}`);
      if (!Array.isArray(data)) throw new Error('팀 방문지 조회 실패');
      const rows = (Array.isArray(data) ? data : []).map((row) => ({
        ...row, id: row.id ?? row.taskId ?? row.task_id,
        status: row.status ?? row.taskStatus ?? row.task_status ?? 'pending',
        lat: row.lat ?? row.latitude, lng: row.lng ?? row.longitude,
      }));
      await applyTeamRows(rows);
      if (requestId === teamLoadIdRef.current) await AsyncStorage.setItem(`${key}_locations`, JSON.stringify(rows));
    } catch (error) {
      console.log('팀 방문지 조회 실패:', error);
      try {
        const cached = await AsyncStorage.getItem(`${key}_locations`);
        if (cached) await applyTeamRows(JSON.parse(cached));
      } catch (cacheError) {
        console.log('팀 지도 복원 실패:', cacheError);
      }
    }
  }, [activeGroup, user?.userId, workspaceCacheKey, calendarDayKey]);

  useEffect(() => {
    if (!workspaceReady || !user?.userId || !activeGroup?.groupId) return;
    const key = `${workspaceCacheKey()}_team_route`;
    if (teamLoadedKeyRef.current !== key) return;
    const snapshot = JSON.stringify(teamSessionRef.current);
    teamSaveQueueRef.current = teamSaveQueueRef.current
      .then(() => AsyncStorage.setItem(key, snapshot))
      .catch((error) => console.log('팀 지도 경로 저장 실패:', error));
  }, [teamLocations, teamRouteSegments, teamCurrentSegmentIndex, teamOptimized, teamIsGuiding, teamRouteResumeToken, workspaceReady, workspaceCacheKey, user?.userId, activeGroup?.groupId, calendarDayKey]);

  const refreshCurrentWorkspace = useCallback(async () => {
    const assignments = refreshGroupAssignments();
    await Promise.all([
      assignments,
      loadWorkspaceLocations(),
      activeGroup && !isPersonalGroup(activeGroup)
        ? loadTeamLocations(activeGroup, assignments)
        : Promise.resolve(),
    ]);
  }, [activeGroup, loadTeamLocations, loadWorkspaceLocations, refreshGroupAssignments]);

  const syncHandlers = useRef(null);
  syncHandlers.current = { refreshCurrentWorkspace, refreshAvailableGroups, selectActiveGroup, activeGroup, user };
  useEffect(() => {
    if (!user?.userId || !workspaceReady) return;
    let active = true;
    const off = liveSync.subscribe(event => {
      const topics = event.topics || [], handlers = syncHandlers.current;
      if (topics.some(t => ['account', 'resync'].includes(t)) && (!event.userIds?.length || event.userIds.includes(user.userId))) {
        groupApi('/api/sync/me').then(profile => { if (active && profile.userId === user.userId) setUser(old => JSON.stringify(old) === JSON.stringify(profile) ? old : profile); }).catch(() => {});
      }
      if (topics.some(t => ['groups', 'resync'].includes(t))) {
        handlers.refreshAvailableGroups().then(groups => {
          if (!active) return;
          const current = groups.find(g => Number(g.groupId) === Number(syncHandlers.current.activeGroup?.groupId));
          const next = current || groups.find(isPersonalGroup) || groups[0];
          if (next) {
            if (Number(next.groupId) !== Number(syncHandlers.current.activeGroup?.groupId)) handlers.selectActiveGroup(next);
            else setActiveGroup(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
          }
          else { setActiveGroup(null); setRouteLocations([]); setTeamLocations([]); }
        }).catch(() => {});
      }
      if (topics.some(t => ['tasks', 'groups', 'resync'].includes(t))) handlers.refreshCurrentWorkspace();
    });
    const subscription = AppState.addEventListener('change', state => {
      exitConfirmation.current.reset();
      if (state === 'active') { setCalendarDayKey(getLocalDateKey()); liveSync.resume(); } else liveSync.pause();
    });
    liveSync.start(); if (AppState.currentState !== 'active') liveSync.pause();
    return () => { active = false; off(); subscription.remove(); liveSync.stop(); };
  }, [user?.userId, workspaceReady]);

  // The web queues only an authenticated user's own destination. The app resolves
  // the workspace and starts the existing SDK flow after its location is ready.
  useEffect(() => {
    if (!user?.userId || !workspaceReady) return;
    let active = true, checking = false;
    const check = async () => {
      if (checking || AppState.currentState !== 'active') return;
      checking = true;
      try {
        const request = await groupApi('/api/navigation-handoffs/pending');
        if (!active || !request?.pending || request.requestId === navigationHandoffSeen.current) return;
        const groups = await groupApi(`/api/groups/user/${user.userId}`);
        if (!active) return;
        const group = groups.find(g => Number(g.groupId) === Number(request.groupId));
        if (!group) return;
        navigationHandoffSeen.current = request.requestId;
        setWebNavigationRequest(request);
        go('mapDirect');
        await selectActiveGroup(group);
      } catch (error) {
        // Offline and older servers leave the app's existing navigation intact.
      } finally { checking = false; }
    };
    check();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    const link = Linking.addEventListener('url', event => { if (event.url?.startsWith('pang3://navigation')) check(); });
    const off = liveSync.subscribe(event => { if (event.topics?.some(t => t === 'navigation' || t === 'resync')) check(); });
    return () => { active = false; off(); subscription.remove(); link.remove(); };
  }, [user?.userId, workspaceReady, selectActiveGroup]);

  useEffect(() => {
    if (screen === 'main' && user?.userId) {
      refreshCurrentWorkspace();
    }
  }, [screen, user?.userId, refreshCurrentWorkspace]);

  /*
 * 로그인한 사용자가 있고 알림 권한이 이미 허용돼 있으면
 * Expo Push Token을 백엔드에 등록한다.
 */
  useEffect(() => {

    if (!user?.userId) {
      console.log('[Notification DEBUG] userId 없음');
      return undefined;
    }

    let cancelled = false;

    const syncToken = async () => {
      console.log(
        '[Notification DEBUG] 토큰 동기화 시작 userId =',
        user.userId
      );

      const granted = await checkNotificationPermission();

      console.log(
        '[Notification DEBUG] permission =',
        granted
      );

      if (!granted || cancelled) {
        console.log(
          '[Notification DEBUG] 권한 없음 또는 취소됨'
        );
        return;
      }

      const result = await syncPushTokenForUser(user);

      console.log(
        '[Notification DEBUG] 토큰 등록 결과 =',
        { success: result.success, reason: result.reason }
      );
    };

    syncToken();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncToken();
    });

    return () => {
      cancelled = true;
      appStateSubscription.remove();
    };
  }, [user?.userId]);
  /*
   * 앱이 실행 중일 때 업무 푸시를 받으면
   * 현재 업무/담당자 데이터를 바로 새로고침한다.
   * 아침/퇴근 요약 알림은 데이터 재조회가 필요하지 않아 제외한다.
   */
  useEffect(() => {
    if (!user?.userId) {
      return undefined;
    }

    const refreshTypes = new Set([
      NOTIFICATION_TYPES.TASK_ASSIGNED,
      NOTIFICATION_TYPES.ASSIGNEE_CHANGED,
      NOTIFICATION_TYPES.PRIORITY_CHANGED,
      NOTIFICATION_TYPES.TASK_TRANSFER_REQUESTED,
      NOTIFICATION_TYPES.TASK_TRANSFER_RESPONDED,
    ]);

    const receivedSubscription =
      addNotificationReceivedListener((notification) => {
        const type =
          notification?.request?.content?.data?.type;

        if (refreshTypes.has(type)) {
          refreshCurrentWorkspace();
        }
      });

    const handleResponse = async (response) => {
        if (!workspaceReady || !response) return;
        const notificationId = response.notification?.request?.identifier;
        if (notificationId && handledNotificationRef.current === notificationId) return;
        const type =
          response?.notification?.request?.content?.data?.type;

        if (refreshTypes.has(type)) {
          if (notificationId) handledNotificationRef.current = notificationId;
          clearLastNotificationResponse().catch(() => {});
          const data = response.notification.request.content.data;
          if ([NOTIFICATION_TYPES.TASK_TRANSFER_REQUESTED, NOTIFICATION_TYPES.TASK_TRANSFER_RESPONDED].includes(type)) {
            try {
              // Fetch membership before switching: the notification may belong to another group.
              const groups = await groupApi(`/api/groups/user/${user.userId}`);
              const target = groups.find((group) => String(group.groupId) === String(data.groupId));
              if (!target) return;
              await navigateSafely(() => {
                selectActiveGroup(target);
                historyRef.current = [];
                setGroupWorkspaceTab('transfer');
                screenRef.current = 'groupWorkspace';
                setScreen('groupWorkspace');
              });
            } catch (error) {
              console.log('[Notification] 이관 화면 열기 실패:', error.message);
              showAlert('알림', '업무 이관 화면을 열지 못했습니다. 그룹의 업무 이관 탭에서 확인해주세요.');
            }
            return;
          }
          refreshCurrentWorkspace();

          // 알림을 눌렀을 때 현재 업무공간 홈으로 이동한다.
          navigateSafely(() => {
            historyRef.current = [];
            setGroupHomeTab('dashboard');
            screenRef.current = 'groupHome';
            setScreen('groupHome');
          });
        }
      };
    const responseSubscription = addNotificationResponseListener(handleResponse);
    getLastNotificationResponse().then(handleResponse).catch(() => {});

    return () => {
      receivedSubscription?.remove?.();
      responseSubscription?.remove?.();
    };
  }, [
    user?.userId,
    workspaceReady,
    selectActiveGroup,
    refreshCurrentWorkspace,
  ]);

  useEffect(() => {
    refreshGroupAssignments();
  }, [refreshGroupAssignments]);

  const stopGuidanceForAccess = useCallback(() => {
    endRouteSession();
    void stopRouteNotification();
    setIsGuiding(false);
    setTeamIsGuiding(false);
  }, []);
  const resetLoggedOut = () => {
    setPendingSocialUser(null);
    if (currentRouteRef.current?.isGuiding || teamSessionRef.current?.isGuiding) endRouteSession();
    stopRouteNotification();

    setWorkspaceReady(false);
    teamLoadedKeyRef.current = null;
    teamLoadIdRef.current++;
    loadedWorkspaceKeyRef.current = null;
    workPlanRef.current = { rows: [], choices: {}, key: null };
    setPendingWork([]);
    setMapInitialized(false);
    setUser(null);
    setGroupWorkspaceTab('dashboard');
    setActiveGroup(null);
    setAvailableGroups([]);
    setGroupAssignments([]);
    setSelectedLocation(null);
    setActionType(null);
    setRouteLocations([]);
    setDownloadInfo(null);
    setMapRecordReturn(null);
    setReportSelections({});
    setRoadPath([]);
    setRouteSegments([]);
    setCurrentSegmentIndex(0);
    setOptimized(false);
    setIsGuiding(false);
    setTotalDuration(null);

    setTeamLocations([]);
    setTeamRoadPath([]);
    setTeamRouteSegments([]);
    setTeamCurrentSegmentIndex(0);
    setTeamOptimized(false);
    setTeamIsGuiding(false);
    setTeamTotalDuration(null);
    setTeamPanelOpen(true);

    setTodayLocationsLoaded(false);

    historyRef.current = [];
    screenRef.current = 'login';
    setScreen('login');
  };

  const handleLogin = (loginUser) => {
    setWorkspaceReady(false);
    if (loginUser.socialProfilePending === true) {
      setPendingSocialUser(loginUser);
      setUser(null);
      setActiveGroup(null);
      historyRef.current = [];
      go('socialProfile', { replace: true });
      return;
    }
    setPendingSocialUser(null);
    loadedWorkspaceKeyRef.current = null;
    workspaceLoadIdRef.current++;
    teamLoadedKeyRef.current = null;
    teamLoadIdRef.current++;
    setRouteLocations([]);
    setTodayLocationsLoaded(false);
    setUser(loginUser);
    setGroupAssignments([]);
    restoreActiveGroup(loginUser);
    historyRef.current = [];
    go('mapDirect', { replace: true });
  };
  const handleLogout = async () => {
    setAuthLoading(true);
    let timer;
    try {
      if (user?.userId) await Promise.race([
        unregisterPushTokenForUser(user),
        new Promise(resolve => { timer = setTimeout(resolve, 3000); }),
      ]);
    }
    finally {
      clearTimeout(timer);
      try { await session.logout(); }
      catch { showAlert('로그아웃', '이 기기에서는 로그아웃했습니다. 서버 연결이 없어 로그인 해제 확인은 완료하지 못했습니다.'); }
      resetLoggedOut();
      setAuthLoading(false);
    }
  };
  const restoreLogin = async () => {
    setAuthLoading(true); setAuthError('');
    try { const restored = await session.restore(); if (restored) handleLogin(restored); }
    catch { setAuthError('로그인 연결을 확인하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'); }
    finally { setAuthLoading(false); }
  };
  useEffect(() => { restoreLogin(); return subscribeAuthExpired(resetLoggedOut); }, []);

  const openReportPreview = (report, { fromWorkspace = false } = {}) => {
    setPreviewReport({ progressId: report.progressId, title: report.title || report.reportName || report.detailAddress || '보고서' });
    if (fromWorkspace) setGroupWorkspaceBehind(true);
    go('reportPreview');
  };
  // iOS 등 바로 받을 수 없는 기기: 고른 건들을 기존 다운로드 화면으로
  const openReportDownloads = (reports, returnTo) => {
    setDownloadInfo({ progressIds: reports.map(report => report.progressId), userId: user.userId, returnTo });
    go('download');
  };

  const handleLeaveGroup = async (leftGroupId) => {
    const refreshed = await refreshAvailableGroups();
    const groups = refreshed.length
      ? refreshed
      : availableGroups.filter((item) => Number(item.groupId) !== Number(leftGroupId));
    setAvailableGroups(groups);
    const nextGroup = groups.find(isPersonalGroup) || groups[0] || null;
    await selectActiveGroup(nextGroup);
    historyRef.current = [];
    go('groupHome', { replace: true });
  };



  const onLocationClick = (
    loc,
    type
  ) => {
    setSelectedLocation(loc);
    setActionType(type);
    go('fieldAction');
  };

  const openWorkspaceMap = () => {
    go('mapDirect');
  };

  const openGroupWorkspace = () => {
    // 하단 '그룹' 탭은 항상 그룹 선택 화면부터 연다.
    // 사용자가 '내 그룹'에서 그룹을 선택한 뒤에만 업무현황으로 진입한다.
    go('groupHome');
  };

  const renderGuidanceNavigation = closeMenu => (
    <BottomNavigation
      screen={screen}
      onMap={() => { closeMenu(); openWorkspaceMap(); }}
      onReport={() => { closeMenu(); go('reportList'); }}
      onGroup={() => { closeMenu(); openGroupWorkspace(); }}
      onSettings={() => { closeMenu(); go('settings'); }}
    />
  );

  if (authLoading || authError) return <SafeAreaProvider><SafeAreaView style={styles.safe}>
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 20 }}>
      <Text>{authLoading ? '로그인을 확인하고 있습니다…' : authError}</Text>
      {!!authError && <TouchableOpacity onPress={restoreLogin}><Text style={{ color: colors.primary }}>다시 연결하기</Text></TouchableOpacity>}
    </View>
    <CustomAlertHost />
  </SafeAreaView></SafeAreaProvider>;
  if (pendingSocialUser) return <SafeAreaProvider><SafeAreaView style={styles.safe} edges={['bottom']}>
    <StatusBar barStyle="dark-content" />
    <SocialSignupScreen key={pendingSocialUser.userId} user={pendingSocialUser} onComplete={handleLogin} onCancel={handleLogout} />
    <CustomAlertHost />
  </SafeAreaView></SafeAreaProvider>;
  return (
    <SubscriptionIntroHost userId={user?.userId} accountControls={screen === 'settings'} onOpenSettings={() => setScreen('settings')} onAccessBlocked={stopGuidanceForAccess}>{onShowSubscription => (
    <SafeAreaProvider>
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <View
        style={styles.app}
        onTouchStart={() => exitConfirmation.current.reset()}
        {...swipeBackHandlers}
      >
        <StatusBar barStyle="dark-content" />

        <View style={styles.screenHost}>
        {screen === 'login' && (
          <LoginScreen
            onLogin={handleLogin}
              onRegister={() =>
                go('register')
              }
            />
          )}

          {screen === 'register' && (
            <RegisterScreen
              onBack={() =>
                goBack('login')
              }
            />
          )}
        {(screen === 'main' || screen === 'dashboard') && (
          <DashboardScreen
            user={user}
            group={activeGroup}
            onBack={() => goBack('mapDirect')}
            onSettings={() => go('settings')}
          />
        )}

          {screen === 'groupHome' && (
            <GroupScreen
              user={user}
              activeGroup={activeGroup}
              tab={groupHomeTab}
              onTabChange={setGroupHomeTab}
              overview={<DashboardScreen key={activeGroup?.groupId || 'none'} embedded user={user} group={activeGroup} onSettings={() => go('settings')} />}
              onBack={() =>
                goBack('mapDirect')
              }
              onCreate={() =>
                go('groupCreate')
              }
              onOpenGroup={async (group) => {
                rememberAvailableGroup(group);
                if (String(group?.groupId) !== String(activeGroup?.groupId)) {
                  await selectActiveGroup(group);
                  return;
                }
                setPersonalWorkspaceTab('dashboard');
                setGroupWorkspaceTab('dashboard');
                go(isPersonalGroup(group) ? 'workStatus' : 'groupWorkspace');
              }}
            />
          )}

          {screen === 'groupCreate' && (
            <GroupCreateScreen
              user={user}
              onBack={() =>
                go('groupHome')
              }
              onCreated={(group) => {
                rememberAvailableGroup(group);
                selectActiveGroup(group);
                setGroupWorkspaceTab('settings');
                go('groupWorkspace', { replace: true });
              }}
            />
          )}

          {activeGroup && !isPersonalGroup(activeGroup) && (screen === 'groupWorkspace' || (groupWorkspaceBehind && ['download', 'fieldAction', 'reportPreview'].includes(screen))) && (
            <View style={[styles.persistentMapLayer, screen !== 'groupWorkspace' && styles.hiddenMapLayer]}
              pointerEvents={screen === 'groupWorkspace' ? 'auto' : 'none'} accessibilityElementsHidden={screen !== 'groupWorkspace'}>
            <GroupWorkspaceScreen
              isActive={screen === 'groupWorkspace'}
              user={user}
              group={activeGroup}
              assignments={groupAssignments}
              tab={groupWorkspaceTab}
              onTabChange={(nextTab) => {
                setGroupWorkspaceTab(nextTab);
                if (nextTab === 'dashboard' || nextTab === 'transfer') refreshGroupAssignments();
              }}
              onRefresh={refreshCurrentWorkspace}
              onBack={() => goBack('groupHome')}
              onTransfer={(member) => {
                setTransferTargetMember(member || null);
                go('transfer');
              }}
              onSettings={() => go('groupSettings')}
              onUpdatedGroup={next => {
                const updated = {...activeGroup,...next};
                rememberAvailableGroup(updated); selectActiveGroup(updated);
              }}
              onLeaveGroup={handleLeaveGroup}
              // H5: 프로젝트 탭 '건별 보고서' — 그룹 보고서 화면과 같은 이동
              onEditReport={(report) => {
                setSelectedLocation({ id: report.taskId, status: report.taskStatus || report.progressStatus,
                  lat: report.latitude, lng: report.longitude, detailAddress: report.detailAddress,
                  roadAddress: report.roadAddress, reportProgressId: report.progressId });
                setGroupWorkspaceBehind(true);
                setActionType('report'); go('fieldAction');
              }}
              onOpenReport={(report) => {
                setDownloadInfo({ progressId: report.progressId, userId: user.userId, returnTo: 'groupWorkspace' });
                setGroupWorkspaceBehind(true);
                go('download');
              }}
              onOpenReports={(reports) => { setGroupWorkspaceBehind(true); openReportDownloads(reports, 'groupWorkspace'); }}
              onPreviewReport={(report) => openReportPreview(report, { fromWorkspace: true })}
              onOpenProject={(project) => {
                setOpenedProject(project);
                go('project');
              }}
            />
            </View>
          )}

          {screen === 'project' && user && openedProject && (
            <ProjectScreen
              key={openedProject.projectId}
              user={user}
              projectId={openedProject.projectId}
              initialProject={openedProject}
              onReportViewChange={rememberProjectReportView}
              onEditReport={(report) => {
                setSelectedLocation({ id: report.taskId, status: report.taskStatus || report.progressStatus,
                  lat: report.latitude, lng: report.longitude, detailAddress: report.detailAddress,
                  roadAddress: report.roadAddress, reportName: report.reportName, reportProgressId: report.progressId });
                setActionType('report'); go('fieldAction');
              }}
              onBack={() => goBack('groupWorkspace')}
              onOpenReport={(report) => {
                setOpenedCompiledReport(report);
                go('compiledReportView');
              }}
            />
          )}

          {screen === 'reportPreview' && user && previewReport && (
            <CompiledReportViewScreen
              key={`preview-${previewReport.progressId}`}
              user={user}
              progressId={previewReport.progressId}
              title={previewReport.title}
              onBack={() => goBack('reportList')}
            />
          )}

          {screen === 'compiledReportView' && user && openedCompiledReport && (
            <CompiledReportViewScreen
              key={openedCompiledReport.reportId}
              user={user}
              reportId={openedCompiledReport.reportId}
              title={openedCompiledReport.title}
              onBack={() => goBack('project')}
            />
          )}

          {screen === 'groupSettings' && activeGroup && (
            <GroupSettingsScreen
              key={screen}
              user={user}
              group={activeGroup}
              mode="settings"
              onBack={() => goBack('groupWorkspace')}
              onUpdatedGroup={(group) => {
                rememberAvailableGroup(group);
                selectActiveGroup(group);
              }}
              onLeaveGroup={handleLeaveGroup}
            />
          )}

          {screen === 'groupDetail' &&
            activeGroup && (
              <GroupSettingsScreen
                user={user}
                group={activeGroup}
                onBack={() =>
                  go('groupHome')
                }
                onUpdatedGroup={(group) => {
                  rememberAvailableGroup(group);
                  selectActiveGroup(group);
                }}
                onLeaveGroup={handleLeaveGroup}
                onWorkStatus={() => { refreshCurrentWorkspace(); go('workStatus'); }}
                onTransfer={(member) => {
                setTransferTargetMember(member || null);
                go('transfer');
              }}
                onReports={() => go('groupReports')}
              />
            )}

        {screen === 'publicDataAssignment' && activeGroup && (
          <MapScreen
            onPhotoUploadHome={() => go('main')}
            root={false}
            user={user}
            onUpdatedUser={setUser}
            renderGuidanceNavigation={renderGuidanceNavigation}
            onSearchVisibilityChange={setMapSearchVisible}
            selectedDong={selectedDong}
            onSelectedDongChange={updateSelectedDong}
            activeGroup={activeGroup}
            onSelectGroup={selectActiveGroup}
            publicDataMode
            locations={routeLocations}
            setLocations={setRouteLocations}
            previewMarkers={leaderMapMarkers}
            previewOnlyRegistrations={!isPersonalGroup(activeGroup)}
            locationScope={isPersonalGroup(activeGroup) ? 'personal' : 'team'}
            groupAssignments={groupAssignments}
            onBack={() => goBack('groupDetail')}
            onDataChanged={refreshCurrentWorkspace}
            onLocationClick={onLocationClick}
            roadPath={roadPath}
            setRoadPath={setRoadPath}
            routeSegments={routeSegments}
            setRouteSegments={setRouteSegments}
            currentSegmentIndex={currentSegmentIndex}
            setCurrentSegmentIndex={setCurrentSegmentIndex}
            optimized={optimized}
            setOptimized={setOptimized}
            isGuiding={isGuiding}
            setIsGuiding={setIsGuiding}
            totalDuration={totalDuration}
            setTotalDuration={setTotalDuration}
            panelOpen={panelOpen}
            setPanelOpen={setPanelOpen}
          />
        )}

        {screen === 'teamLocations' && activeGroup && (
          <MapScreen
            onPhotoUploadHome={() => go('main')}
            root={false}
            user={user}
            onUpdatedUser={setUser}
            renderGuidanceNavigation={renderGuidanceNavigation}
            onSearchVisibilityChange={setMapSearchVisible}
            selectedDong={selectedDong}
            onSelectedDongChange={updateSelectedDong}
            locations={teamLocations}
            setLocations={setTeamLocations}
            activeGroup={activeGroup}
            onSelectGroup={selectActiveGroup}
            locationScope="team"
            groupAssignments={groupAssignments}
            onBack={() => {
              refreshCurrentWorkspace();
              go('groupDetail');
            }}
            onLocationClick={onLocationClick}
            onDataChanged={refreshCurrentWorkspace}
            roadPath={teamRoadPath}
            setRoadPath={setTeamRoadPath}
            routeSegments={teamRouteSegments}
            setRouteSegments={setTeamRouteSegments}
            currentSegmentIndex={teamCurrentSegmentIndex}
            setCurrentSegmentIndex={setTeamCurrentSegmentIndex}
            optimized={teamOptimized}
            setOptimized={setTeamOptimized}
            isGuiding={teamIsGuiding}
            routeResumeToken={teamRouteResumeToken}
            setIsGuiding={setTeamIsGuiding}
            totalDuration={teamTotalDuration}
            setTotalDuration={setTeamTotalDuration}
            panelOpen={teamPanelOpen}
            setPanelOpen={setTeamPanelOpen}
          />
        )}

          {screen === 'assignment' &&
            activeGroup && (
              <AssignmentScreen
                user={user}
                group={activeGroup}
                onBack={() => {
                  refreshCurrentWorkspace();
                  go('groupDetail');
                }}
                onChanged={refreshCurrentWorkspace}
              />
            )}

          {screen === 'workStatus' &&
            activeGroup && !isPersonalGroup(activeGroup) && (
              <WorkStatusScreen
                user={user}
                group={activeGroup}
                assignments={groupAssignments}
                onBack={() => go('groupHome')}
                onRefresh={refreshCurrentWorkspace}
              />
            )}

          {activeGroup && user && isPersonalGroup(activeGroup) && (screen === 'workStatus' || personalWorkspaceTab === 'reports' && ['download', 'fieldAction', 'reportPreview'].includes(screen)) && (
            <View style={[styles.persistentMapLayer, screen !== 'workStatus' && styles.hiddenMapLayer]} pointerEvents={screen === 'workStatus' ? 'auto' : 'none'} accessibilityElementsHidden={screen !== 'workStatus'}>
              <PersonalWorkspaceScreen key={`${user.userId}:${activeGroup.groupId}`} user={user} group={activeGroup} assignments={groupAssignments}
                tab={personalWorkspaceTab} onTabChange={setPersonalWorkspaceTab} isActive={screen === 'workStatus'}
                onBack={() => go('groupHome')} onRefresh={refreshCurrentWorkspace}
                onEditReport={report => {
                  setSelectedLocation({ id: report.taskId, status: report.taskStatus || report.progressStatus,
                    lat: report.latitude, lng: report.longitude, detailAddress: report.detailAddress, roadAddress: report.roadAddress, reportProgressId: report.progressId });
                  setActionType('report'); go('fieldAction');
                }}
                onOpenReport={report => { setDownloadInfo({ progressId: report.progressId, userId: user.userId, returnTo: 'workStatus' }); go('download'); }}
                onOpenReports={reports => openReportDownloads(reports, 'workStatus')}
                onPreviewReport={report => openReportPreview(report)} />
            </View>
          )}

          {screen === 'transfer' && activeGroup && !isPersonalGroup(activeGroup) && (
            <TransferScreen
              user={user}
              group={activeGroup}
              initialRecipientId={transferTargetMember?.userId || null}
              initialRecipientName={transferTargetMember?.name || transferTargetMember?.loginId || ''}
              onBack={() => {
                setTransferTargetMember(null);
                goBack('groupWorkspace');
              }}
              onChanged={refreshCurrentWorkspace}
            />
          )}

          {screen === 'settings' && (
            <SettingsScreen
              user={user}
              activeGroup={activeGroup}
              onShowGuide={onShowGuide}
              onShowSubscription={onShowSubscription}
              onBack={() => goBack('mapDirect')}
              onUpdatedUser={setUser}
              onLogout={handleLogout}
              onDeleteAccount={handleLogout}
            />
          )}

        {mapInitialized && (
          <View
            style={[
              styles.persistentMapLayer,
              screen !== 'mapDirect' && styles.hiddenMapLayer,
            ]}
            pointerEvents={screen === 'mapDirect' ? 'auto' : 'none'}
            accessibilityElementsHidden={screen !== 'mapDirect'}
            importantForAccessibility={
              screen === 'mapDirect' ? 'auto' : 'no-hide-descendants'
            }
          >
            <MapScreen
              onPhotoUploadHome={() => go('main')}
              user={user}
              selectedDong={selectedDong}
              onSelectedDongChange={updateSelectedDong}
              locations={routeLocations}
              setLocations={
                setRouteLocations
              }
              previewMarkers={[]}
              previewOnlyRegistrations={false}
              activeGroup={activeGroup}
              onSelectGroup={selectActiveGroup}
              locationScope="personal"
              groupAssignments={activeGroup?.groupId ? groupAssignments : []}
              onBack={() =>
                goBack('main')
              }
              onLocationClick={
                onLocationClick
              }
              onDataChanged={refreshCurrentWorkspace}
              roadPath={roadPath}
              setRoadPath={setRoadPath}
              routeSegments={
                routeSegments
              }
              setRouteSegments={
                setRouteSegments
              }
              currentSegmentIndex={
                currentSegmentIndex
              }
              setCurrentSegmentIndex={
                setCurrentSegmentIndex
              }
              optimized={optimized}
              setOptimized={setOptimized}
              isGuiding={isGuiding}
              setIsGuiding={setIsGuiding}
              totalDuration={
                totalDuration
              }
              setTotalDuration={
                setTotalDuration
              }
              panelOpen={panelOpen}
              setPanelOpen={setPanelOpen}
              isActive={screen === 'mapDirect'}
              persistNormalMap
              routeResumeToken={routeResumeToken}
              recordReturn={mapRecordReturn?.workspace === workspaceCacheKey() && mapRecordReturn?.day === calendarDayKey ? mapRecordReturn : null}
              webNavigationRequest={webNavigationRequest}
              onWebNavigationHandled={requestId => setWebNavigationRequest(previous => previous?.requestId === requestId ? null : previous)}
              pendingWork={pendingWork}
              onAddWork={addWorkToMap}
              onUpdatedUser={setUser}
              renderGuidanceNavigation={renderGuidanceNavigation}
              onSearchVisibilityChange={setMapSearchVisible}
            />
          </View>
        )}

          {screen === 'fieldAction' && (
            <FieldActionScreen
              key={`${selectedLocation?.id ?? selectedLocation?.taskId}:${selectedLocation?.reportProgressId || 'latest'}`}
              workspaceKey={workspaceCacheKey()}
              registerNavigationGuard={registerNavigationGuard}
              user={user}
              location={selectedLocation}
              actionType={actionType}
              onBack={() =>
                goBack('reportList')
              }
              onPositionChanged={(saved) => {
                const apply = items => items.map(loc => Number(loc.id ?? loc.taskId) === Number(selectedLocation?.id ?? selectedLocation?.taskId)
                  ? { ...loc, latitude: saved.taskLatitude, longitude: saved.taskLongitude, lat: saved.taskLatitude, lng: saved.taskLongitude } : loc);
                setRouteLocations(apply); setTeamLocations(apply); setGroupAssignments(apply);
                refreshCurrentWorkspace();
              }}
              onSave={(savedReport) => {
                const applySavedStatus = (items) =>
                  items.map((loc) =>
                    Number(loc.id ?? loc.taskId) ===
                      Number(selectedLocation?.id ?? selectedLocation?.taskId)
                      ? {
                        ...loc,
                        reportName: savedReport.reportName || loc.reportName,
                        completedAt: savedReport.completedAt || loc.completedAt,
                        status:
                          savedReport.taskStatus || savedReport.progressStatus ||
                          savedReport.status ||
                          loc.status,
                        latitude:
                          savedReport.taskLatitude ?? savedReport.latitude ?? loc.latitude,
                        longitude:
                          savedReport.taskLongitude ?? savedReport.longitude ?? loc.longitude,
                        lat:
                          savedReport.taskLatitude ?? savedReport.latitude ?? savedReport.lat ?? loc.lat ?? loc.latitude,
                        lng:
                          savedReport.taskLongitude ?? savedReport.longitude ?? savedReport.lng ?? loc.lng ?? loc.longitude,
                      }
                      : loc
                  );

                setRouteLocations(applySavedStatus);
                setTeamLocations(applySavedStatus);
                setGroupAssignments(applySavedStatus);
                refreshCurrentWorkspace();

                if (!selectedLocation?.reportProgressId) {
                  setMapRecordReturn({ taskId: String(selectedLocation?.id ?? selectedLocation?.taskId),
                    lat: savedReport.taskLatitude ?? savedReport.latitude, lng: savedReport.taskLongitude ?? savedReport.longitude,
                    status: savedReport.taskStatus || savedReport.progressStatus, workspace: workspaceCacheKey(), day: getLocalDateKey(), token: Date.now() });
                }
                goBack('reportList', { bypass: true });
              }}
            />
          )}

          {screen === 'reportList' && (
            <ReportListScreen
              selectedIds={reportSelections[workspaceCacheKey()] || []}
              onSelectionChange={(ids) => setReportSelections((previous) => ({ ...previous, [workspaceCacheKey()]: ids }))}
              locations={routeLocations}
              selectedDong={selectedDong}
              loading={!todayLocationsLoaded}
              user={user}
              activeGroup={activeGroup}
              onSelectGroup={selectActiveGroup}
              groupAssignments={
                groupAssignments
              }
              onBack={() =>
                goBack('mapDirect')
              }
              onSelectLocation={(loc) => {
                setSelectedLocation(loc);
                setActionType('report');
                go('fieldAction');
              }}
              onPreviewReport={(report) => openReportPreview(report)}
              onCreateReport={selectedLocations => {
                setDownloadInfo({ locations: selectedLocations, userId: user.userId, returnTo: 'reportList' });
                go('download');
              }}
            />
          )}

          {activeGroup && user && (!isPersonalGroup(activeGroup) || screen === 'groupReports') && ['groupReports', 'download', 'fieldAction', 'reportPreview'].includes(screen) && (
            <View style={[styles.persistentMapLayer, screen !== 'groupReports' && styles.hiddenMapLayer]}
              pointerEvents={screen === 'groupReports' ? 'auto' : 'none'} accessibilityElementsHidden={screen !== 'groupReports'}>
            <GroupReportsScreen
              key={`${user.userId}:${activeGroup.groupId}`}
              isActive={screen === 'groupReports'}
              group={activeGroup}
              user={user}
              selectedDong={selectedDong}
              onBack={() => goBack('groupWorkspace')}
              onEditReport={(report) => {
                setSelectedLocation({ id: report.taskId, status: report.taskStatus || report.progressStatus,
                  lat: report.latitude, lng: report.longitude, detailAddress: report.detailAddress,
                  roadAddress: report.roadAddress, reportProgressId: report.progressId });
                setActionType('report'); go('fieldAction');
              }}
              onOpenReport={(report) => {
                setDownloadInfo({ progressId: report.progressId, userId: user.userId, returnTo: 'groupReports' });
                go('download');
              }}
              onOpenReports={(reports) => openReportDownloads(reports, 'groupReports')}
              onPreviewReport={(report) => openReportPreview(report)}
            />
            </View>
          )}

          {screen === 'download' && (
            <DownloadScreen
              onBack={() =>
                goBack(downloadInfo?.returnTo || 'groupReports')
              }
              downloadInfo={
                downloadInfo
              }
            />
          )}

        </View>

        {user &&
          !(['mapDirect', 'teamLocations', 'publicDataAssignment'].includes(screen) && mapSearchVisible) &&
          !((['mapDirect', 'publicDataAssignment'].includes(screen) && isGuiding) || (screen === 'teamLocations' && teamIsGuiding)) &&
          !['login', 'register'].includes(screen) && (
            <BottomNavigation
              screen={screen}
              onSettings={() => go('settings')}
              // 하단 메뉴도 홈에서 선택한 현재 작업공간을 그대로 따른다.
              onMap={openWorkspaceMap}
              onReport={() => go('reportList')}
              onGroup={openGroupWorkspace}
            />
          )}

        {user && inviteToken && <GroupInviteDialog key={`${user.userId}:${inviteToken}`} user={user} token={inviteToken}
          onClose={() => pendingInvite.current?.clear(inviteToken).catch(() => {})}
          onJoined={async result => {
            const groups = await refreshAvailableGroups();
            const joined = groups.find(group => Number(group.groupId) === Number(result.groupId));
            if (joined) { await selectActiveGroup(joined); setGroupWorkspaceTab('dashboard'); }
            if (await pendingInvite.current?.clear(inviteToken)) go(joined ? 'groupWorkspace' : 'groupHome');
          }} />}
        {user && <LocalReportHost key={user.userId} />}
        <CustomAlertHost />
      </View>
    </SafeAreaView>
    </SafeAreaProvider>
    )}</SubscriptionIntroHost>
  );
}


function BottomNavigation({
  screen,
  onSettings,
  onMap,
  onReport,
  onGroup,
}) {
  const activeTab =
    screen === 'mapDirect' ||
      screen === 'teamLocations' ||
      screen === 'publicDataAssignment'
      ? 'map'
      : [
        'reportList',
        'fieldAction',
        'report',
        'download',
        'reportPreview',
      ].includes(screen)
        ? 'report'
        : [
          'groupHome',
          'groupCreate',
          'groupDetail',
          'groupWorkspace',
          'groupSettings',
          'groupReports',
          'project',
          'compiledReportView',
          'transfer',
          'workStatus',
          'assignment',
        ].includes(screen)
          ? 'group'
          : 'settings';

  return (
    <View style={styles.bottomNav}>
      <BottomNavItem
        icon={
          activeTab === 'map'
            ? 'map'
            : 'map-outline'
        }
        label="지도"
        active={activeTab === 'map'}
        onPress={onMap}
      />

      <BottomNavItem
        icon={
          activeTab === 'report'
            ? 'document-text'
            : 'document-text-outline'
        }
        label="보고서"
        active={activeTab === 'report'}
        onPress={onReport}
      />

      <BottomNavItem
        icon={
          activeTab === 'group'
            ? 'people'
            : 'people-outline'
        }
        label="그룹"
        active={activeTab === 'group'}
        onPress={onGroup}
      />
      <BottomNavItem
        icon={activeTab === 'settings' ? 'settings' : 'settings-outline'}
        label="설정"
        active={activeTab === 'settings'}
        onPress={onSettings}
      />
    </View>
  );
}

function BottomNavItem({
  icon,
  label,
  active,
  onPress,
}) {
  return (
    <TouchableOpacity
      style={styles.bottomNavItem}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <Ionicons
        name={icon}
        size={23}
        color={
          active
            ? colors.primary
            : colors.textFaint
        }
      />

      <Text
        style={[
          styles.bottomNavLabel,
          active &&
          styles.bottomNavLabelActive,
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },

  app: {
    flex: 1,
    backgroundColor: colors.background,
  },

  screenHost: {
    flex: 1,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },

  persistentMapLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },

  hiddenMapLayer: {
    left: '100%',
  },

  bottomNav: {

    flexDirection: 'row',
    alignItems: 'center',

    borderTopWidth: 1,
    borderTopColor: colors.line,

    shadowColor: '#1D4F91',

    shadowRadius: 12,
    shadowOffset: {
      width: 0,
      height: -4,
    }, backgroundColor: colors.surface, elevation: 0, shadowOpacity: 0, height: 67, },

  bottomNavItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },

  bottomNavLabel: {


    fontWeight: '700', fontSize: 11, color: colors.textSoft, },

  bottomNavLabelActive: {
    color: colors.primary,
    fontWeight: '900',
  },

});
