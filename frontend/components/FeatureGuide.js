import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, Mask, Rect } from 'react-native-svg';
import { colors } from '../constants/design';
import { useScreenBackHandler } from '../utils/screenBack';
import { completeFeatureGuide, featureGuideKey, hasSeenFeatureGuide } from '../utils/featureGuideState';
import { featureGuideLayout } from '../utils/featureGuideLayout';

// Inline in the current screen (including the photo editor's existing Modal).
// No extra native Modal, automatic feature activation, or network requests.
export default function FeatureGuide({ id, userId, visible = true, targetRef, title, description, onTargetPress, targetLabel }) {
  const key = featureGuideKey(id, userId);
  const overlay = useRef(null), generation = useRef(0), closing = useRef(false), measurementTimer = useRef(null);
  const [pendingKey, setPendingKey] = useState(null);
  const [geometry, setGeometry] = useState(null);
  const [cardHeight, setCardHeight] = useState(230);
  const dimensions = useWindowDimensions();
  const pending = visible && pendingKey === key;
  useEffect(() => {
    let active = true;
    closing.current = false;setGeometry(null);setPendingKey(null);
    if (visible) hasSeenFeatureGuide(key).then(seen => { if (active && !seen) setPendingKey(key); });
    return () => { active = false;generation.current += 1; };
  }, [key, visible]);
  const measure = useCallback(() => {
    const current = generation.current;
    overlay.current?.measureInWindow((overlayX, overlayY, width, height) => {
      targetRef.current?.measureInWindow((x, y, targetWidth, targetHeight) => {
        if (current !== generation.current || closing.current) return;
        const target = { x:x-overlayX, y:y-overlayY, width:targetWidth, height:targetHeight };
        if (featureGuideLayout({ width, height, target })) {
          clearInterval(measurementTimer.current);setGeometry({ width, height, target });
        }
        else setGeometry(null);
      });
    });
  }, [targetRef]);
  useEffect(() => {
    if (!pending) return;
    setGeometry(null);
    // Keep waiting for a button inside a ScrollView to enter the viewport.
    measurementTimer.current = setInterval(measure, 160);
    return () => { clearInterval(measurementTimer.current);generation.current += 1; };
  }, [pending, measure, dimensions.width, dimensions.height]);
  const acknowledge = () => {
    if (closing.current) return false;
    closing.current = true;generation.current += 1;setPendingKey(null);setGeometry(null);
    void completeFeatureGuide(key);return true;
  };
  useScreenBackHandler(() => { acknowledge();return true; }, pending && Boolean(geometry));
  if (!pending) return null;
  const layout = geometry && featureGuideLayout({ ...geometry, cardHeight });
  return <View ref={overlay} collapsable={false} onLayout={measure} style={styles.overlay}
    pointerEvents={layout ? 'auto' : 'none'} accessibilityViewIsModal={Boolean(layout)}>
    {layout && <>
      <Svg width={geometry.width} height={geometry.height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs><Mask id="feature-guide-hole"><Rect width="100%" height="100%" fill="white" /><Rect {...layout.hole} rx={13} fill="black" /></Mask></Defs>
        <Rect width="100%" height="100%" fill="#0C1932" fillOpacity={0.66} mask="url(#feature-guide-hole)" />
        <Rect {...layout.hole} rx={13} fill="none" stroke="#FFFFFF" strokeWidth={2} />
      </Svg>
      {onTargetPress && <TouchableOpacity accessibilityRole="button" accessibilityLabel={targetLabel || title} style={[styles.target, { left:geometry.target.x, top:geometry.target.y, width:geometry.target.width, height:geometry.target.height }]}
        onPress={() => { if (acknowledge()) onTargetPress(); }} />}
      <ScrollView testID="feature-guide-card" style={[styles.card, { left:layout.cardLeft, top:layout.cardTop, width:layout.cardWidth, height:Math.min(cardHeight,layout.maxHeight) }]}
        contentContainerStyle={styles.cardBody} bounces={false} onContentSizeChange={(_, height) => { if (height > 0) setCardHeight(height); }}>
        <Text style={styles.eyebrow}>처음 사용 안내</Text>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.confirm} onPress={acknowledge}><Text style={styles.confirmText}>확인</Text></TouchableOpacity>
      </ScrollView>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex:10000, elevation:10000 },
  target: { position:'absolute' },
  card: { position:'absolute', backgroundColor:colors.surface, borderRadius:20, elevation:2 },
  cardBody: { padding:20 },
  eyebrow: { fontSize:11, fontWeight:'700', color:colors.primary, marginBottom:8 },
  title: { fontSize:20, lineHeight:28, fontWeight:'800', color:colors.text, letterSpacing:-0.5 },
  description: { fontSize:14, lineHeight:23, color:colors.textSoft, marginTop:10 },
  confirm: { minHeight:44, alignSelf:'flex-end', paddingHorizontal:14, justifyContent:'center', marginTop:12 },
  confirmText: { fontSize:14, fontWeight:'800', color:colors.primary },
});
