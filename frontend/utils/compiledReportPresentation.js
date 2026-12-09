export const REPORT_STAGES = [
  {key:'before',label:'작업 전'}, {key:'during',label:'작업 중'}, {key:'after',label:'작업 후'},
];
export const stageLabel = (item,stage) => `${stage.label}(${item.stageDates?.[stage.key] || '날짜 미기록'})`;
export function reportPeriod(summary) {
  const {from,to}=summary?.period || {};
  if(!from && !to) return '완료일 미기록';
  return from===to ? from : `${from || '미기록'} ~ ${to || '미기록'}`;
}
// Keep original card/pin numbers while sorting the location list across all sections.
export function reportLocations(sections) {
  let number=0;
  return (sections||[]).flatMap(section=>(section.items||[]).map(item=>({item,number:++number,label:section.label})))
    .sort((a,b)=>String(a.item.completedAt || '9999').localeCompare(String(b.item.completedAt || '9999')) || a.number-b.number);
}
