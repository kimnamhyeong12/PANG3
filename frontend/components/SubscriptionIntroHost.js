import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SubscriptionScreen from '../screens/SubscriptionScreen';
import { hasSeenSubscriptionNotice, markSubscriptionNoticeSeen } from '../utils/subscriptionOffer';
import { colors } from '../constants/design';

// A pre-launch offer preview, not an entitlement gate. Billing is not configured yet.
export default function SubscriptionIntroHost({ userId, children }) {
  const account = userId == null ? null : String(userId);
  const [checked, setChecked] = useState({ account:null, seen:true });
  const [replay, setReplay] = useState(false);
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
  if (account !== null && !ready) return <View style={styles.loading}><ActivityIndicator color={colors.primary} accessibilityLabel="앱을 준비하고 있어요" /></View>;
  if (account !== null && (!checked.seen || replay)) return <SubscriptionScreen onClose={close} />;
  return children(open);
}
const styles = StyleSheet.create({ loading:{ flex:1, backgroundColor:colors.background, justifyContent:'center', alignItems:'center' } });
