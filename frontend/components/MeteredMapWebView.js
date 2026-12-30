import React,{forwardRef,useMemo} from 'react';
import { View,Text } from 'react-native';
import { WebView as NativeWebView } from 'react-native-webview';
import { useProviderAdmission } from '../utils/useProviderAdmission';
import { meterMapHtml } from '../utils/meteredMapHtml';

function MapDocument({source,onError,...props},ref) {
  const html=source?.html || '';
  const state=useProviderAdmission('map-web',html,10,onError);
  const metered=useMemo(()=>state?.grant?{...source,html:meterMapHtml(html,10,state.grant.validUntil)}:null,[html,state?.grant]);
  if(!metered)return <View style={props.style}><Text>{state?.error?.message || '지도 사용량 확인 중'}</Text></View>;
  return <NativeWebView {...props} ref={ref} source={metered} onError={onError}/>;
}
const MeteredDocument=forwardRef(MapDocument);
/** Local/report WebViews without Kakao scripts keep their existing rendering path. */
export const MeteredMapWebView=forwardRef(function MeteredMapWebView(props,ref) {
  return /dapi\.kakao\.com|kakao\.maps/.test(props.source?.html || '')
    ? <MeteredDocument {...props} ref={ref}/>:<NativeWebView {...props} ref={ref}/>;
});
export const WebView=MeteredMapWebView;
