import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import OnboardingGuide from './OnboardingGuide';
import { hasSeenWelcome, markWelcomeSeen } from './onboarding/storage';
import { colors } from '../constants/design';

export default function AppGuideHost({ children }) {
  const [checked, setChecked] = useState({ ready:false, seen:false });
  const [replay, setReplay] = useState(false);
  const ready = checked.ready;
  const firstVisit = ready && !checked.seen;
  useEffect(() => {
    let active = true;
    setReplay(false);
    hasSeenWelcome(AsyncStorage).then(seen => {
      if (active) setChecked({ ready:true, seen });
    });
    return () => { active = false; };
  }, []);
  const openGuide = useCallback(() => setReplay(true), []);
  const finish = useCallback(() => {
    if (firstVisit) void markWelcomeSeen(AsyncStorage);
    setChecked({ ready:true, seen:true });
    setReplay(false);
  }, [firstVisit]);
  return <View style={styles.host}>
    {ready && checked.seen && children(openGuide)}
    {!ready && <View style={styles.loading}><ActivityIndicator color={colors.primary} accessibilityLabel="앱을 준비하고 있어요" /></View>}
    {ready && (firstVisit || replay) && <OnboardingGuide onFinish={finish} onLogin={firstVisit ? finish : undefined} />}
  </View>;
}

const styles = StyleSheet.create({
  host: { flex: 1, backgroundColor: colors.background },
  loading: { ...StyleSheet.absoluteFill, backgroundColor:colors.background, zIndex:20000, justifyContent: 'center', alignItems: 'center' },
});
