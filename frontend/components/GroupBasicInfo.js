import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { CardTitle, PrimaryButton, ScreenHeader } from './ui';
import WorkRegionField from './WorkRegionField';
import { parseWorkRegion, serializeWorkRegion, isOptionalWorkRegionValid } from '../utils/workRegion';
import { groupApi } from '../utils/groupApi';
import { colors } from '../constants/design';

export default function GroupBasicInfo({ group, user, onSaved }) {
  const [open, setOpen] = useState(false), [name, setName] = useState(''), [region, setRegion] = useState({sido:'',sigungu:'',gu:''});
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false);
  const canEdit = group?.role === 'LEADER' && !(group.personal || group.personalWorkspace);
  const edit = () => { setName(group.groupName || ''); setRegion(parseWorkRegion(group.regionSido, group.regionSigungu)); setError(''); setOpen(true); };
  const close = () => { if (!lock.current) setOpen(false); };
  const save = async () => {
    if (lock.current || !canEdit || !name.trim() || !isOptionalWorkRegionValid(region)) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const next = await groupApi(`/api/groups/${group.groupId}/basics`, {method:'PATCH', body:JSON.stringify({leaderUserId:user.userId,
        name:name.trim(),regionSido:region.sido,regionSigungu:serializeWorkRegion(region),
        regionAdmCode:region.sido === group.regionSido && serializeWorkRegion(region) === group.regionSigungu ? group.regionAdmCode : ''})});
      await onSaved?.(next); setOpen(false);
    } catch (failure) { setError(failure.message); } finally { lock.current = false; setBusy(false); }
  };
  return <>
    <CardTitle icon="information-circle-outline" title="기본 정보" actionLabel={canEdit ? '수정' : undefined} actionIcon="create-outline" onAction={edit} />
    <View style={{gap:12,paddingVertical:12}}><Text style={{color:colors.textSoft}}>그룹명</Text><Text style={{color:colors.text,fontWeight:'700'}}>{group.groupName}</Text>
      <Text style={{color:colors.textSoft}}>활동지역</Text><Text style={{color:colors.text,fontWeight:'700'}}>{[group.regionSido,group.regionSigungu].filter(Boolean).join(' ') || '미설정'}</Text></View>
    <Modal visible={open} animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={{flex:1,backgroundColor:colors.background}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScreenHeader title="기본정보 수정" onBack={close}/><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:24,gap:20}}>
          <Text style={{color:colors.text,fontWeight:'700'}}>그룹명</Text><TextInput accessibilityLabel="그룹명" value={name} onChangeText={setName} maxLength={100} editable={!busy}
            style={{minHeight:48,padding:12,borderWidth:1,borderColor:colors.line,borderRadius:12,color:colors.text}}/>
          <WorkRegionField label="활동지역" value={region} onChange={setRegion} disabled={busy}/>
          {!!error && <Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
          <PrimaryButton title={busy ? '저장 중…' : '저장'} disabled={busy || !name.trim() || !isOptionalWorkRegionValid(region)} onPress={save}/>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  </>;
}
