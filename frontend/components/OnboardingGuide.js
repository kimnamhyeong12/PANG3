import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Modal, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from '../components/MeteredMapWebView';
import { colors } from '../constants/design';
import { createGuideDocument } from './onboarding/document';

export default function OnboardingGuide({ onFinish, onLogin }) {
  const view = useRef(null), finished = useRef(false), page = useRef(0);
  const [reducedMotion, setReducedMotion] = useState(null);
  const [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReducedMotion(value); }).catch(() => { if (active) setReducedMotion(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (reducedMotion === null || loaded || failed) return;
    const timer = setTimeout(() => setFailed(true), 10000);
    return () => clearTimeout(timer);
  }, [reducedMotion, loaded, failed, attempt]);
  const source = useMemo(() => ({ html: createGuideDocument(Boolean(reducedMotion)), baseUrl: 'about:blank' }), [reducedMotion]);
  const finish = () => { if (!finished.current) { finished.current = true; onFinish(); } };
  const back = () => {
    if (!loaded || failed || page.current === 0) finish();
    else view.current?.injectJavaScript('window.pinworkGuideBack?.();true;');
  };
  const receive = event => {
    let message;
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (message?.channel !== 'pinwork-onboarding-v1') return;
    if (message.type === 'ready') { setLoaded(true); setFailed(false); }
    if (message.type === 'page' && Number.isInteger(message.page) && message.page >= 0 && message.page <= 4) page.current = message.page;
    if (message.type === 'finish' && ['skip', 'complete', 'back'].includes(message.reason)) finish();
  };
  return <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={back}>
    <SafeAreaProvider><SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle="dark-content" />
      {reducedMotion !== null && !failed && <WebView key={attempt} ref={view} style={styles.web} source={source}
        originWhitelist={['about:blank']} onShouldStartLoadWithRequest={request => request.url === 'about:blank'}
        onMessage={receive} onError={() => setFailed(true)} onContentProcessDidTerminate={() => setFailed(true)}
        onRenderProcessGone={() => setFailed(true)} javaScriptEnabled domStorageEnabled={false}
        allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
        setSupportMultipleWindows={false} javaScriptCanOpenWindowsAutomatically={false} mixedContentMode="never"
        textZoom={100} showsVerticalScrollIndicator={false} bounces={false} overScrollMode="never" />}
      {(!loaded || failed) && <View style={styles.fallback}>
        {failed ? <><Text style={styles.message}>가이드를 불러오지 못했어요.</Text><TouchableOpacity style={styles.action} accessibilityRole="button" onPress={() => { page.current = 0; setLoaded(false); setFailed(false); setAttempt(value => value + 1); }}><Text style={styles.actionText}>다시 시도</Text></TouchableOpacity></> : <ActivityIndicator color={colors.primary} accessibilityLabel="가이드를 준비하고 있어요" />}
        <TouchableOpacity style={styles.action} accessibilityRole="button" onPress={finish}><Text style={styles.actionText}>건너뛰기</Text></TouchableOpacity>
      </View>}
      {onLogin && <TouchableOpacity style={styles.login} accessibilityRole="button" onPress={finish}>
        <Text style={styles.loginText}>이미 계정이 있어요 · 로그인</Text>
      </TouchableOpacity>}
    </SafeAreaView></SafeAreaProvider>
  </Modal>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background }, web: { flex: 1, backgroundColor: colors.background },
  fallback: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center', gap: 16, backgroundColor: colors.background },
  message: { color: colors.textSoft, fontSize: 14 },
  action: { minHeight: 44, minWidth: 100, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  login: { minHeight:44, alignItems:'center', justifyContent:'center', paddingHorizontal:20 },
  loginText: { color:colors.textSoft, fontSize:13, fontWeight:'600' },
});
