const assert=require('node:assert/strict'),babel=require('@babel/core'),path=require('node:path');
const moduleValue={exports:{}};
new Function('module','exports',babel.transformFileSync(path.join(__dirname,'../utils/compiledReportPresentation.js'),{
 configFile:false,babelrc:false,plugins:[require.resolve('@babel/plugin-transform-modules-commonjs')],
}).code)(moduleValue,moduleValue.exports);
const {reportLocations,reportPeriod,REPORT_STAGES,stageLabel}=moduleValue.exports;
const sections=[{label:'A동',items:[{progressId:1,completedAt:'2026-10-13T09:00:00'},{progressId:3,completedAt:null}]},{label:'B동',items:[{progressId:2,completedAt:'2026-10-09T10:00:00'}]}];
assert.deepEqual(reportLocations(sections).map(row=>row.number),[3,1,2],'global date sort must preserve the card/pin identity');
assert.equal(sections[0].items[0].progressId,1,'sorting must not rewrite snapshot order');
assert.equal(reportPeriod({period:{from:'2026-10-09',to:'2026-10-13'}}),'2026-10-09 ~ 2026-10-13');
assert.equal(reportPeriod({}),'완료일 미기록');
assert.equal(stageLabel({stageDates:{before:'2026-12-09'}},REPORT_STAGES[0]),'작업 전(2026-12-09)');
assert.equal(stageLabel({},REPORT_STAGES[2]),'작업 후(날짜 미기록)');
console.log('PASS report presentation: global completion-date order, stable card/pin links, target period and explicit missing stage dates');
