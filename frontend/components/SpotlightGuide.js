import React, { useCallback, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, Mask, Rect } from 'react-native-svg';
import { colors } from '../constants/design';

// Measure both views in window coordinates so safe areas and modal insets cancel out.
export default function SpotlightGuide({ visible, targetRef, title, description, onTargetPress, onDismiss }) {
  const overlayRef = useRef(null);
  const [geometry, setGeometry] = useState(null);
  const measure = useCallback(() => {
    overlayRef.current?.measureInWindow((overlayX, overlayY, width, height) => {
      targetRef.current?.measureInWindow((x, y, targetWidth, targetHeight) => {
        if (width > 0 && height > 0 && targetWidth > 0 && targetHeight > 0) {
          setGeometry({ x: x - overlayX, y: y - overlayY, targetWidth, targetHeight, width, height });
        }
      });
    });
  }, [targetRef]);
  const centerX = geometry ? geometry.x + geometry.targetWidth / 2 : 0;
  const centerY = geometry ? geometry.y + geometry.targetHeight / 2 : 0;
  const spotlightRadius = geometry ? Math.max(geometry.targetWidth, geometry.targetHeight) / 2 + 8 : 0;
  const cardWidth = geometry ? Math.min(320, geometry.width - 40) : 0;
  const cardLeft = geometry ? Math.max(20, Math.min(centerX - cardWidth + 48, geometry.width - cardWidth - 20)) : 20;

  return <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onShow={measure} onRequestClose={onDismiss} onDismiss={() => setGeometry(null)}>
    <View ref={overlayRef} collapsable={false} onLayout={measure} style={styles.overlay} accessibilityViewIsModal>
      {geometry && <>
        <Svg width={geometry.width} height={geometry.height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs><Mask id="spotlight"><Rect width="100%" height="100%" fill="white" /><Circle cx={centerX} cy={centerY} r={spotlightRadius} fill="black" /></Mask></Defs>
          <Rect width="100%" height="100%" fill="#0C1932" fillOpacity={0.66} mask="url(#spotlight)" />
          <Circle cx={centerX} cy={centerY} r={spotlightRadius + 4} fill="none" stroke="white" strokeOpacity={0.35} strokeWidth={1.5} />
        </Svg>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="그룹 만들기" onPress={onTargetPress} activeOpacity={0.85} style={[styles.target, { left: geometry.x, top: geometry.y, width: geometry.targetWidth, height: geometry.targetHeight }]}>
          <Ionicons name="add" size={27} color={colors.primary} />
        </TouchableOpacity>
        <View style={[styles.card, { top: centerY + spotlightRadius + 25, left: cardLeft, width: cardWidth }]}>
          <View style={[styles.arrow, { left: Math.max(20, Math.min(centerX - cardLeft - 8, cardWidth - 36)) }]} />
          <Text style={styles.eyebrow}>그룹 시작하기</Text>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Text style={styles.description}>{description}</Text>
          <View style={styles.footer}>
            <Text style={styles.hint}>위의 + 버튼을 눌러보세요</Text>
            <TouchableOpacity accessibilityRole="button" onPress={onDismiss} style={styles.skip}><Text style={styles.skipText}>건너뛰기</Text></TouchableOpacity>
          </View>
        </View>
      </>}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  target: { position: 'absolute', backgroundColor: colors.surface, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  card: { position: 'absolute', backgroundColor: colors.surface, borderRadius: 22, padding: 24, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 10 },
  arrow: { position: 'absolute', top: -7, width: 16, height: 16, backgroundColor: colors.surface, transform: [{ rotate: '45deg' }] },
  eyebrow: { fontSize: 12, fontWeight: '800', color: colors.primary, marginBottom: 10 },
  title: { fontSize: 22, lineHeight: 31, fontWeight: '800', letterSpacing: -0.7, color: colors.text },
  description: { fontSize: 14, lineHeight: 22, color: colors.textSoft, marginTop: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginTop: 18, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 },
  hint: { fontSize: 11, color: colors.textSoft, flexShrink: 1 },
  skip: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
  skipText: { fontSize: 12, color: colors.textSoft, fontWeight: '700' },
});
