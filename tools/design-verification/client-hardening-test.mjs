import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const XLSX=require('../../frontend/node_modules/xlsx');
const dataUrl=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const limitsSource=await readFile(new URL('../../frontend/utils/workbookLimits.js',import.meta.url),'utf8');
const {validateWorkbookBytes}=await import(dataUrl(limitsSource));
const readerSource=(await readFile(new URL('../../web/src/lib/importWorkbook.js',import.meta.url),'utf8')).replace('../../../frontend/utils/workbookLimits.js',dataUrl(limitsSource));
const {readImportWorkbook}=await import(dataUrl(readerSource));
const {kakaoLocalRequest}=await import(dataUrl(await readFile(new URL('../../frontend/utils/kakaoLocal.js',import.meta.url),'utf8')));
assert.equal(XLSX.version,'0.20.3');assert.equal(require('../../web/node_modules/xlsx').version,'0.20.3');
const request=kakaoLocalRequest('https://dapi.kakao.com/v2/local/geo/coord2address.json?x=129&y=35',{headers:{Authorization:'KakaoAK old-client-key'}},'https://api.test');
assert.equal(request.url,'https://api.test/api/maps/local/geo/coord2address.json?x=129&y=35');assert.equal(request.options.headers.Authorization,undefined);
assert.throws(()=>kakaoLocalRequest('https://dapi.kakao.com/internal',{headers:{}},'https://api.test'));
const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['이름','주소'],['시험 방문지','부산']]),'Visits');
const bytes=new Uint8Array(XLSX.write(book,{type:'array',bookType:'xlsx',compression:true}));
const read=readImportWorkbook(bytes,'visits.xlsx',XLSX);assert.equal(XLSX.utils.sheet_to_json(read.Sheets.Visits)[0]['이름'],'시험 방문지');
const csv=readImportWorkbook(Buffer.from('PK,주소\nvisit,부산'),'valid.csv',XLSX);assert.equal(XLSX.utils.sheet_to_json(csv.Sheets[csv.SheetNames[0]])[0].PK,'visit');
assert.throws(()=>validateWorkbookBytes(new Uint8Array(5*1024*1024+1)),/5MB/);
const bomb=bytes.slice(),view=new DataView(bomb.buffer);let central=-1;
for(let i=0;i<bomb.length-4;i++)if(view.getUint32(i,true)===0x02014b50){central=i;break;}
assert(central>=0);view.setUint32(central+24,33*1024*1024,true);assert.throws(()=>validateWorkbookBytes(bomb),/압축 해제/);
for(const address of ['A5002','BM1']){
 const excessive=XLSX.utils.book_new();XLSX.utils.book_append_sheet(excessive,{[address]:{t:'s',v:'outside'},'!ref':`A1:${address}`},'Large');
 assert.throws(()=>readImportWorkbook(XLSX.write(excessive,{type:'array',bookType:'xlsx'}),'large.xlsx',XLSX),/5,001행/);
}
console.log('PASS: server-only lookup credentials, bounded real XLSX import, expansion/row/column limits, both parser versions');
