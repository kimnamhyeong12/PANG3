import React, { useRef, useState } from 'react';
import { Share, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SecondaryButton } from './ui';
import { groupApi } from '../utils/groupApi';
import { showAlert } from './CustomAlert';
import { colors } from '../constants/design';
export default function GroupInviteLinkButton({ groupId, groupName, buttonRef, compact = false }) {
  const [link, setLink] = useState(null), [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const share = async () => {
    if (lock.current) return; lock.current = true; setBusy(true);
    try {
      const current = link && Date.parse(link.expiresAt) > Date.now() ? link : await groupApi(`/api/groups/${groupId}/invite-links`, { method: 'POST' });
      setLink(current);
      await Share.share({ title: '핀워크 그룹 초대', message: `${groupName || '핀워크 그룹'}에 초대합니다. 링크를 열고 로그인 후 참여해 주세요.\n${current.url}` });
    } catch (failure) { showAlert('초대 링크 공유 실패', failure.message); }
    finally { lock.current = false; setBusy(false); }
  };
  if (compact) return <TouchableOpacity ref={buttonRef} collapsable={false} accessibilityRole="button" accessibilityLabel="초대 링크 공유" disabled={busy} onPress={share}
    style={{ minHeight:44, paddingHorizontal:8, flexDirection:'row', alignItems:'center', gap:4, borderRadius:10, borderWidth:1, borderColor:colors.line, opacity:busy ? 0.5 : 1 }}>
    <Ionicons name="share-social-outline" size={16} color={colors.primary} /><Text style={{ fontSize:11, color:colors.primary, fontWeight:'700' }}>{busy ? '처리 중…' : '초대 링크 공유'}</Text>
  </TouchableOpacity>;
  return <View style={{ gap: 8, marginTop: 12 }}><View ref={buttonRef} collapsable={false}><SecondaryButton title={busy ? '처리 중…' : '초대 링크 공유'} icon="share-social-outline" disabled={busy} onPress={share} /></View><Text style={{ color: colors.textSoft, fontSize: 12, lineHeight: 20 }}>링크를 가진 사람이 참여할 수 있어요. 유효기간 7일 · 최대 50명</Text></View>;
}
