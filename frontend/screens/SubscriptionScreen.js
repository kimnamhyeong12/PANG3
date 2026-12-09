import React, { useEffect, useRef, useState } from 'react';
import { Linking, Modal, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../constants/design';
import { useScreenBackHandler } from '../utils/screenBack';
import { subscriptionOffer } from '../utils/subscriptionOffer';
import { createPlayBilling } from '../services/playBilling';

const features = ['하루 방문지 최대 10곳 관리', '도보·차량 경로최적화와 길 안내', '작업 사진 기록과 보고서 생성'];

export default function SubscriptionScreen({ onClose, access, onVerified }) {
  const [panel, setPanel] = useState(null);
  const [billing, setBilling] = useState({ loading: true, ready: false, busy: false, selection: null });
  const controller = useRef(null);
  useEffect(() => {
    const flow = createPlayBilling({
      onState: state => setBilling(current => ({ ...current, ...state })),
      onNotice: setPanel,
      onVerified: result => { onVerified?.(result); setPanel({ title: '구독을 확인했어요', text: `Google Play 구독이 확인됐어요. 이용 기간은 ${new Date(result.expiresAt).toLocaleDateString('ko-KR')}까지예요.` }); },
    });
    controller.current = flow;
    void flow.start();
    return () => { controller.current = null; flow.dispose(); };
  }, []);
  useScreenBackHandler(() => {
    if (panel) setPanel(null);
    else onClose();
    return true;
  }, true);
  const displayPrice = billing.selection?.price || subscriptionOffer.displayPrice;
  const trialDays = billing.selection ? billing.selection.trialDays : 0;
  const price = `월 ${displayPrice}`;
  const details = {
    info: {
      title: '구독 안내',
      text: `가입 후 7일 동안 개인 방문지 총 7곳과 현장 보고서 총 7건을 결제 없이 만들 수 있어요. 하루 1개 제한은 없고, 그룹 기능은 구독자 전용이에요.\n\n체험 종료 후에는 기존 자료 조회·다운로드를 포함한 업무 기능에 구독이 필요해요. 체험만 이용하면 자동 결제되지 않아요.\n\n구독 신청 시 ${price}으로 매월 자동 갱신돼요. Google Play 신청 화면에서 금액과 결제일을 확인하고 언제든 해지할 수 있어요. 계정 탈퇴와 구독 해지는 별개예요.`,
    },
  };
  const activePanel = typeof panel === 'string' ? details[panel] : panel;
  return <SafeAreaProvider><SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
    <StatusBar barStyle="dark-content" />
    <View style={styles.header}>
      <Text style={styles.brand}>핀워크<Text style={styles.brandDot}>.</Text></Text>
      <Text style={styles.headerLabel}>구독 안내</Text>
    </View>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <View style={styles.intro}>
        <Text style={styles.title}>{trialDays ? '7일 무료로\n가볍게 시작하세요.' : '핀워크로\n현장 업무를 관리하세요.'}</Text>
        <Text style={styles.subtitle}>방문지 관리부터 현장 보고서까지 한 번에.</Text>
        {access?.enforced && <Text style={styles.subtitle}>{access.state==='EXPIRED' ? '7일 체험이 끝났어요. 구독 후 업무를 이어갈 수 있어요.' : access.state==='SUBSCRIBED' ? '구독 이용 중이에요.' : `체험 방문지 ${access.visitsRemaining}/7곳 · 보고서 ${access.reportsRemaining}/7건 남음\n체험 종료: ${new Date(access.trialEndsAt).toLocaleDateString('ko-KR')}`}</Text>}
        {access?.state!=='SUBSCRIBED' && <Text style={styles.subtitle}>가입 후 7일 · 개인 방문지 7곳 · 보고서 7건 무료{ '\n' }그룹 기능 및 체험 종료 후 자료 조회·다운로드는 구독이 필요해요.</Text>}
      </View>
      <View style={styles.plan} accessibilityLabel={`${trialDays ? '7일 무료체험 후 ' : ''}${price}`}>
        <View style={styles.planHeader}>
          <Text style={styles.planName}>핀워크 월 구독</Text>
          {!!trialDays && <View style={styles.trialBadge}><Text style={styles.trialText}>첫 7일 무료</Text></View>}
        </View>
        <Text style={styles.after}>{trialDays ? '무료체험이 끝나면' : billing.selection ? '매월 자동 갱신' : '예정 구독 요금'}</Text>
        <View style={styles.priceRow}>
          <Text style={styles.month}>월</Text>
          <Text style={styles.price}>{displayPrice.replace(/[₩원\s]/g, '')}<Text style={styles.won}>원</Text></Text>
        </View>
        <View style={styles.planDivider} />
        <Text style={styles.planCopy}>Google Play에서 언제든 해지할 수 있어요.</Text>
      </View>
      <View style={styles.features}>{features.map(title => <View style={styles.feature} key={title}>
        <View style={styles.featureIcon}><Ionicons name="checkmark" color={colors.primary} size={16} /></View>
        <Text style={styles.featureTitle}>{title}</Text>
      </View>)}</View>
    </ScrollView>
    <View style={styles.footer}>
      <TouchableOpacity onPress={onClose} accessibilityRole="button" style={styles.linkButton}><Text style={styles.linkText}>{access?.enforced && !access.canUseBusiness ? '계정·고객센터로 이동' : '결제 없이 계속하기'}</Text></TouchableOpacity>
      {!!billing.message && <Text accessibilityRole="text" style={styles.footerNote}>{billing.message}</Text>}
      <TouchableOpacity disabled={!billing.ready || billing.busy || billing.loading} onPress={() => { void controller.current?.buy(); }} accessibilityRole="button" style={[styles.start, (!billing.ready || billing.busy || billing.loading) && { opacity: 0.5 }]}>
        <Text style={styles.startText}>{billing.busy ? '확인 중…' : billing.loading ? '구독 정보 확인 중…' : !billing.ready ? '구독 준비 중' : trialDays ? '7일 무료체험 시작하기' : '월 구독 시작하기'}</Text>
        <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
      </TouchableOpacity>
      <Text style={styles.footerNote}>{trialDays ? '7일 무료 후 ' : ''}{price} · 취소하지 않으면 매월 자동 갱신{ '\n' }실제 결제 조건은 Google Play 신청 화면에서 확인해요.</Text>
      <View style={styles.links}>
        <TouchableOpacity onPress={() => setPanel('info')} accessibilityRole="button" style={styles.linkButton}><Text style={styles.linkText}>구독 안내</Text></TouchableOpacity>
        <TouchableOpacity disabled={billing.busy || billing.loading} onPress={() => { void controller.current?.restore(); }} accessibilityRole="button" style={styles.linkButton}><Text style={styles.linkText}>구매 복원</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => { void Linking.openURL('https://play.google.com/store/account/subscriptions?sku=pinwork_premium&package=kr.co.pinwork.app').catch(() => setPanel({ title: '구독 관리', text: 'Play 스토어의 결제 및 정기 결제 메뉴에서 구독을 관리할 수 있어요.' })); }} accessibilityRole="button" style={styles.linkButton}><Text style={styles.linkText}>구독 관리</Text></TouchableOpacity>
      </View>
    </View>
    <Modal visible={!!activePanel} transparent animationType="fade" onRequestClose={() => setPanel(null)}>
      <View style={styles.overlay}><View style={styles.infoCard}>
        <ScrollView contentContainerStyle={styles.infoBody}>
          <Text style={styles.infoTitle}>{activePanel?.title}</Text>
          <Text style={styles.infoText}>{activePanel?.text}</Text>
          <TouchableOpacity style={styles.infoClose} onPress={() => setPanel(null)} accessibilityRole="button"><Text style={styles.infoCloseText}>돌아가기</Text></TouchableOpacity>
        </ScrollView>
      </View></View>
    </Modal>
  </SafeAreaView></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background }, scroll: { flex: 1 },
  header: { paddingHorizontal: 25, height: 66, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', maxWidth: 520, width: '100%', alignSelf: 'center' },
  brand: { fontSize: 21, fontWeight: '900', letterSpacing: -1, color: colors.text }, brandDot: { color: colors.primary }, headerLabel: { fontSize: 12, color: colors.textSoft },
  body: { paddingHorizontal: 25, maxWidth: 520, width: '100%', alignSelf: 'center' }, intro: { paddingTop: 20 },
  title: { fontSize: 29, lineHeight: 40, letterSpacing: -1.4, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 13, lineHeight: 22, color: colors.textSoft, marginTop: 11 },
  plan: { padding: 21, borderRadius: 21, marginTop: 25, backgroundColor: '#F1F6FF' },
  planHeader: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  planName: { fontSize: 12, color: colors.text }, trialBadge: { backgroundColor: colors.primary, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20 },
  trialText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' }, after: { fontSize: 12, color: colors.textSoft, marginTop: 21 },
  priceRow: { flexDirection: 'row', gap: 6, alignItems: 'baseline', marginTop: 2, flexWrap: 'wrap' },
  month: { fontSize: 21, fontWeight: '600', color: colors.text }, price: { fontSize: 46, lineHeight: 58, fontWeight: '900', letterSpacing: -2, color: colors.text },
  won: { fontSize: 22, fontWeight: '700', letterSpacing: 0 }, planDivider: { height: 1, backgroundColor: colors.line, marginTop: 13, marginBottom: 13 },
  planCopy: { fontSize: 12, lineHeight: 20, color: colors.textSoft }, features: { paddingTop: 25, paddingBottom: 27, gap: 18 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureIcon: { width: 27, height: 27, borderRadius: 14, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  featureTitle: { color: colors.text, fontWeight: '600', fontSize: 13, lineHeight: 20, flex: 1 },
  footer: { paddingHorizontal: 25, paddingTop: 21, paddingBottom: 12, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, width: '100%', maxWidth: 520, alignSelf: 'center' },
  start: { minHeight: 55, paddingVertical: 14, paddingHorizontal: 12, borderRadius: 15, backgroundColor: colors.primary, flexDirection: 'row', gap: 12, justifyContent: 'center', alignItems: 'center' },
  startText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF', flexShrink: 1 }, footerNote: { fontSize: 11, lineHeight: 19, color: colors.textSoft, textAlign: 'center', marginTop: 12 },
  links: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14, marginTop: 9 }, linkButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 3 },
  linkText: { fontSize: 11, color: colors.textSoft, textDecorationLine: 'underline' },
  overlay: { flex: 1, backgroundColor: 'rgba(16,40,91,.38)', padding: 20, justifyContent: 'flex-end' },
  infoCard: { backgroundColor: colors.surface, borderRadius: 22, maxHeight: '85%', maxWidth: 440, width: '100%', alignSelf: 'center', overflow: 'hidden' },
  infoBody: { padding: 25, gap: 18 }, infoTitle: { fontSize: 21, fontWeight: '800', color: colors.text }, infoText: { fontSize: 13, lineHeight: 23, color: colors.textSoft },
  infoClose: { minHeight: 48, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, infoCloseText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
