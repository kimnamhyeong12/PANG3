import React from 'react';
import { Text } from 'react-native';
import { workStatus } from '../constants/design';
import { reportWorkStatus } from '../utils/reportWorkStatus';

export default function ReportWorkStatus({ report }) {
  const tone = workStatus(reportWorkStatus(report));
  return <Text accessibilityLabel={`보고서 상태 ${tone.label}`} style={{ alignSelf:'flex-start', overflow:'hidden',
    paddingHorizontal:9, paddingVertical:4, borderRadius:8, fontSize:12, fontWeight:'800',
    color:tone.ink, backgroundColor:tone.background }}>{tone.label}</Text>;
}
