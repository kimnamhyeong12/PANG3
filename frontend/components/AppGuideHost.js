import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import OnboardingGuide from './OnboardingGuide';
import { hasSeenGuide, markGuideSeen } from './onboarding/storage';
import { colors } from '../constants/design';

export default function AppGuideHost({ children, userId }) {
  const account = userId == null ? null : String(userId);
  const [checked, setChecked] = useState({ account:null, seen:true });
  const [replay, setReplay] = useState(false);
  const ready = checked.account === account;
  const firstVisit = account !== null && ready && !checked.seen;
  useEffect(() => {
    let active = true;
    setReplay(false);
    hasSeenGuide(AsyncStorage, account).then(seen => {
      if (active) setChecked({ account, seen });
    });
    return () => { active = false; };
  }, [account]);
  const openGuide = useCallback(() => setReplay(true), []);
  const finish = useCallback(() => {
    if (firstVisit) void markGuideSeen(AsyncStorage, account);
    setChecked(previous => previous.account === account ? { account, seen:true } : previous);
    setReplay(false);
  }, [firstVisit, account]);
  return <View style={styles.host}>
    {children(openGuide)}
    {!ready && <View style={styles.loading}><ActivityIndicator color={colors.primary} accessibilityLabel="앱을 준비하고 있어요" /></View>}
    {ready && (firstVisit || replay) && <OnboardingGuide key={account} onFinish={finish} />}
  </View>;
}

const styles = StyleSheet.create({
  host: { flex: 1, backgroundColor: colors.background },
  loading: { ...StyleSheet.absoluteFill, backgroundColor:colors.background, zIndex:20000, justifyContent: 'center', alignItems: 'center' },
});
