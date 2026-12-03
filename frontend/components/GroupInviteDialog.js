import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { PrimaryButton, SecondaryButton, ScreenHeader } from './ui';
import { groupApi } from '../utils/groupApi';
import { colors } from '../constants/design';
export default function GroupInviteDialog({ token, user, onClose, onJoined }) {
  const [preview, setPreview] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  const lock = useRef(false);
  useEffect(() => { let active = true; setLoading(true); setPreview(null); setError(''); groupApi(`/api/group-invite-links/${token}`).then(data => { if (active) setPreview(data); }).catch(failure => { if (active) setError(failure.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [token, user.userId, revision]);
  const join = async () => {
    if (lock.current || !preview) return; lock.current = true; setBusy(true); setError('');
    try { const result = preview.alreadyMember ? preview : await groupApi(`/api/group-invite-links/${token}/join`, { method: 'POST' }); await onJoined?.(result); }
    catch (failure) { setError(failure.message); } finally { lock.current = false; setBusy(false); }
  };
  return <Modal visible statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}><SafeAreaProvider><SafeAreaView edges={['bottom','left','right']} style={{ flex:1, backgroundColor:colors.background }}><ScreenHeader title="그룹 초대" onBack={() => { if (!busy) onClose(); }} />
    <ScrollView contentContainerStyle={{ flexGrow:1, justifyContent:'center', alignItems:'center', padding:28, gap:20 }}>
      <View style={{ width:96, height:96, borderRadius:32, backgroundColor:colors.primarySoft, alignItems:'center', justifyContent:'center' }}><Ionicons name="people" size={44} color={colors.primary} /></View>
      {loading ? <><ActivityIndicator color={colors.primary} /><Text style={{ color:colors.textSoft }}>초대를 확인하고 있어요…</Text></> : preview ? <>
        <Text style={{ fontSize:15, color:colors.textSoft }}>초대받은 그룹</Text>
        <Text style={{ fontSize:28, fontWeight:'800', color:colors.text, textAlign:'center' }}>{preview.groupName}</Text>
        {preview.alreadyMember && <Text style={{ color:colors.textSoft }}>이미 참여 중인 그룹이에요.</Text>}
      </> : null}
      {!!error && <Text accessibilityRole="alert" style={{ color:colors.danger, textAlign:'center', lineHeight:24 }}>{error}</Text>}
    </ScrollView>
    <View style={{ padding:24, paddingTop:12 }}>
      {preview ? <PrimaryButton title={busy ? '참여 중…' : preview.alreadyMember ? '그룹으로 이동' : '참여하기'} disabled={busy} onPress={join} />
        : !loading && <SecondaryButton title="다시 확인" onPress={() => setRevision(value => value+1)} />}
    </View>
  </SafeAreaView></SafeAreaProvider></Modal>;
}
