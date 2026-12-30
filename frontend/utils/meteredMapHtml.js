/** Every constructor in a prepaid WebView document consumes one reserved unit. */
export function meterMapHtml(html,units,validUntil) {
  const expires=Date.parse(validUntil);
  if(!Number.isInteger(units)||units<1||units>100||!Number.isFinite(expires))throw Error('지도 사용량을 확인하지 못했습니다.');
  const guarded=String(html).replace(/new\s+(?:window\.)?kakao\.maps\.Map\s*\(/g,'new window.__pinworkBudgetedMap(');
  const script=`<script>(function(){var left=${units},until=${expires};window.__pinworkBudgetedMap=function(){if(left<1||Date.now()>=until)throw new Error('지도 사용량을 모두 사용했어요. 화면을 다시 열어 주세요.');left--;return Reflect.construct(window.kakao.maps.Map,Array.prototype.slice.call(arguments));};})();</script>`;
  return /<head(?:\s[^>]*)?>/i.test(guarded)?guarded.replace(/<head(?:\s[^>]*)?>/i,match=>match+script):script+guarded;
}
