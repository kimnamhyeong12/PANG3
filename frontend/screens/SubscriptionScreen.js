import React, { useState } from 'react';
import { Modal, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../constants/design';
import { useScreenBackHandler } from '../utils/screenBack';
import { subscriptionOffer } from '../utils/subscriptionOffer';

const features = ['하루 방문지 최대 10곳 관리', '도보·차량 경로최적화와 길 안내', '작업 사진 기록과 보고서 생성'];

export default function SubscriptionScreen({ onClose }) {
  const [panel, setPanel] = useState(null);
  useScreenBackHandler(() => {
    if (panel) setPanel(null);
    else onClose();
    return true;
  }, true);
  const price = `월 ${subscriptionOffer.displayPrice}`;
  const details = {
    trial: {
      title: '구독 서비스 준비 중이에요',
      text: `${subscriptionOffer.trialDays}일 무료체험 후 ${price}으로 이용하는 구독을 준비하고 있어요.\n\nGoogle Play 구독 상품이 아직 등록되지 않아 지금은 무료체험이나 결제가 시작되지 않아요.`,
    },
    info: {
      title: '구독 안내',
      text: `무료체험은 대상 계정에 제공돼요. ${subscriptionOffer.trialDays}일 무료체험 후 ${price}이며, 유료 전환에 동의하면 매월 자동 갱신돼요.\n\nGoogle Play에서 해지할 수 있어요. 실제 체험 대상 여부와 첫 결제 예정일은 구독 신청 화면에서 확인하게 돼요.\n\n현재는 구독 상품 출시 준비 중으로 신청과 결제가 진행되지 않아요.`,
    },
    restore: {
      title: '구매 복원 준비 중이에요',
      text: '구독 상품이 출시되면 Google Play의 구매 내역으로 기존 구독을 확인하게 돼요. 현재는 구매 내역을 조회하거나 구독을 복원하지 않아요.',
    },
  };
  const activePanel = panel ? details[panel] : null;
  return <SafeAreaProvider><SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
    <StatusBar barStyle="dark-content" />
    <View style={styles.header}>
      <Text style={styles.brand}>핀워크<Text style={styles.brandDot}>.</Text></Text>
      <Text style={styles.headerLabel}>구독 안내</Text>
    </View>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <View style={styles.intro}>
        <Text style={styles.title}>{subscriptionOffer.trialDays}일 무료로{ '\n' }가볍게 시작하세요.</Text>
        <Text style={styles.subtitle}>방문지 관리부터 현장 보고서까지 한 번에.</Text>
      </View>
      <View style={styles.plan} accessibilityLabel={`${subscriptionOffer.trialDays}일 무료체험 후 ${price}`}>
        <View style={styles.planHeader}>
          <Text style={styles.planName}>핀워크 월 구독</Text>
          <View style={styles.trialBadge}><Text style={styles.trialText}>첫 {subscriptionOffer.trialDays}일 무료</Text></View>
        </View>
        <Text style={styles.after}>무료체험이 끝나면</Text>
        <View style={styles.priceRow}>
          <Text style={styles.month}>월</Text>
          <Text style={styles.price}>{subscriptionOffer.displayPrice.replace(/원$/, '')}<Text style={styles.won}>원</Text></Text>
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
      <TouchableOpacity onPress={() => setPanel('trial')} accessibilityRole="button" style={styles.start}>
        <Text style={styles.startText}>{subscriptionOffer.trialDays}일 무료체험 시작하기</Text>
        <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
      </TouchableOpacity>
      <Text style={styles.footerNote}>{subscriptionOffer.trialDays}일 무료 후 {price} · 유료 전환 동의 후 매월 자동 갱신{ '\n' }무료체험 대상 여부와 첫 결제일은 신청 시 확인해요.</Text>
      <View style={styles.links}>
        <TouchableOpacity onPress={() => setPanel('info')} accessibilityRole="button" style={styles.linkButton}><Text style={styles.linkText}>구독 안내</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setPanel('restore')} accessibilityRole="button" style={styles.linkButton}><Text style={styles.linkText}>구매 복원</Text></TouchableOpacity>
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
