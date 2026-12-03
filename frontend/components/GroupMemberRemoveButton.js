import React, { useRef, useState } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { groupApi } from '../utils/groupApi';
import { showAlert } from './CustomAlert';
import { colors } from '../constants/design';

export default function GroupMemberRemoveButton({ group, user, member, onRemoved }) {
  const lock = useRef(false), [busy, setBusy] = useState(false);
  if (group?.role !== 'LEADER' || group.personal || group.personalWorkspace || member.role === 'LEADER' || Number(member.userId) === Number(user.userId)) return null;
  const remove = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      await groupApi(`/api/groups/${group.groupId}/members/${member.userId}`, {method:'DELETE',body:JSON.stringify({userId:user.userId})});
      await onRemoved?.();
    } catch (failure) { showAlert('팀원 제외 실패', failure.message); }
    finally { lock.current = false; setBusy(false); }
  };
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${member.name} 팀원 제외`} disabled={busy}
    onPress={() => showAlert('팀원 제외', `${member.name}님을 그룹에서 제외할까요? 기존 업무와 보고서는 유지됩니다.`,
      [{text:'취소',style:'cancel'},{text:'팀원 제외',style:'destructive',onPress:remove}])}
    style={{minHeight:40,paddingHorizontal:10,justifyContent:'center',borderWidth:1,borderColor:colors.line,borderRadius:10}}>
    <Text style={{color:colors.danger,fontSize:12,fontWeight:'700'}}>{busy ? '처리 중…' : '팀원 제외'}</Text>
  </TouchableOpacity>;
}
