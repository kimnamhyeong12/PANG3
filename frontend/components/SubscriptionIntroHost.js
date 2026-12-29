import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SubscriptionScreen from '../screens/SubscriptionScreen';
import { hasSeenSubscriptionNotice, markSubscriptionNoticeSeen } from '../utils/subscriptionOffer';
import { colors } from '../constants/design';
import { apiFetch } from '../utils/auth';
import { subscribeSubscriptionRequired } from '../utils/subscriptionAccess';

// Dismissal records only that the introduction was seen; it never grants paid access.
export default function SubscriptionIntroHost({ userId, children, accountControls = false, onOpenSettings, onAccessBlocked }) {
  const account = userId == null ? null : String(userId);
  const [checked, setChecked] = useState({ account:null, seen:true });
  const [replay, setReplay] = useState(false);
  const [access, setAccess] = useState(null);
  const [accessError, setAccessError] = useState(false);
  const refresh = useCallback(async () => {
    if(account==null) return;
    try {
      const response=await apiFetch(`${process.env.EXPO_PUBLIC_API_BASE_URL || ''}/api/billing/play/status`);
      if(!response.ok) throw Error('access-unavailable');
      const result=await response.json();
      if(typeof result?.enforced!=='boolean' || typeof result?.canUseBusiness!=='boolean' || typeof result?.groupAccess!=='boolean') throw Error('invalid-access-status');
      setAccess({account,...result}); setAccessError(false);
    } catch { setAccessError(true); }
  },[account]);
  useEffect(() => {
    setAccess(null); setAccessError(false); void refresh();
    const listener=AppState.addEventListener('change',state => { if(state==='active') void refresh(); });
    // Guidance can remain on screen for hours without another protected API request.
    // Recheck server-owned access while visible; a resume also refreshes immediately.
    const timer = account === null ? null : setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, 60_000);
    return () => { listener.remove(); if (timer !== null) clearInterval(timer); };
  },[refresh]);
  useEffect(() => subscribeSubscriptionRequired(() => {
    if (!accountControls) setReplay(true);
    void refresh();
  }), [refresh, accountControls]);
  const ready = checked.account === account;
  useEffect(() => {
    let active = true; setReplay(false);
    hasSeenSubscriptionNotice(AsyncStorage, account).then(seen => { if (active) setChecked({ account, seen }); });
    return () => { active = false; };
  }, [account]);
  const close = useCallback(() => {
    if (account == null) return;
    void markSubscriptionNoticeSeen(AsyncStorage, account);
    setChecked({ account, seen:true }); setReplay(false);
  }, [account]);
  const open = useCallback(() => setReplay(true), []);
  useEffect(() => {
    if (account !== null && access?.account === account && access.enforced && !access.canUseBusiness) onAccessBlocked?.();
  }, [account, access?.account, access?.enforced, access?.canUseBusiness, onAccessBlocked]);
  if (account !== null && !accountControls && (accessError || !ready || access?.account!==account)) return <View style={styles.loading}>
    {accessError ? <><Text>이용 상태를 확인하지 못했어요.</Text><TouchableOpacity onPress={refresh}><Text>다시 확인</Text></TouchableOpacity><TouchableOpacity onPress={onOpenSettings}><Text>계정·고객센터</Text></TouchableOpacity></>
      : <ActivityIndicator color={colors.primary} accessibilityLabel="앱을 준비하고 있어요" />}
  </View>;
  const locked=access?.enforced && !access.canUseBusiness;
  if (account !== null && (replay || (!accountControls && (!checked.seen || locked)))) return <SubscriptionScreen key={account}
    access={access} onVerified={() => { if (!accountControls) close(); void refresh(); }}
    onClose={locked ? () => { setReplay(false); onOpenSettings?.(); } : close} />;
  return children(open);
}
const styles = StyleSheet.create({ loading:{ flex:1, backgroundColor:colors.background, justifyContent:'center', alignItems:'center' } });
