const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),babel=require('../node_modules/@babel/core');
function harness(){
 const rows=[['방문지명','도로명주소','위도','경도'],...Array.from({length:12},(_,i)=>[`현장 ${i+1}`,`주소 ${i+1}`,'35.1','129'])];
 const sheets={첫째:rows,둘째:[rows[0],...rows.slice(1,3)]},book={SheetNames:Object.keys(sheets),Sheets:sheets};
 let cursor=0,dirty=true,tree;const slots=[],effects=[],alerts=[],posts=[],capacity=[];
 const same=(a,b)=>a&&b&&a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]));
 const react={useState(initial){const i=cursor++;if(!slots[i])slots[i]={value:typeof initial==='function'?initial():initial};return[slots[i].value,v=>{slots[i].value=typeof v==='function'?v(slots[i].value):v;dirty=true;}];},useRef(v){return slots[cursor++]||=( {current:v} );},useMemo(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps))slots[i]={value:fn(),deps};return slots[i].value;},useEffect(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps)){effects.push(()=>{slots[i]?.cleanup?.();slots[i]={deps,cleanup:fn()};});}}};
 const jsx=(type,props)=>({type,props:props||{}}),cache=new Map();
 const request=async(url,options={})=>{if(url.endsWith('/daily-capacity')){capacity.push(url);return{ok:true,json:async()=>({count:2,limit:10})};}const body=JSON.parse(options.body);posts.push(body);return{ok:true,json:async()=>({totalCount:body.locations.length,savedCount:body.locations.length,failedCount:0,failures:[]})};};
 const native={StyleSheet:{create:x=>x,hairlineWidth:1},Platform:{OS:'android'},useWindowDimensions:()=>({width:390,height:844})};
 for(const n of ['View','Text','TextInput','TouchableOpacity','ScrollView','Modal','KeyboardAvoidingView','ActivityIndicator'])native[n]=n;
 function load(file){file=path.resolve(file);if(cache.has(file))return cache.get(file);const exp={};cache.set(file,exp);
  const deps={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'react-native':native,'@expo/vector-icons':{Ionicons:'Icon'},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:24,bottom:24})},'expo-document-picker':{getDocumentAsync:async()=>({assets:[{uri:'file:///test.xlsx',name:'테스트.xlsx'}]})},'expo-file-system':{File:class{get size(){return 100;}async bytes(){return new Uint8Array([80,75]);}}},'expo-file-system/legacy':{},'expo-sharing':{},xlsx:{read:()=>book,utils:{sheet_to_json:sheet=>sheet}},'./ui':{ScreenHeader:'Header',PrimaryButton:'Primary',SecondaryButton:'Secondary',EmptyState:'Empty'},'./CustomAlert':{showAlert:(...args)=>alerts.push(args)},'../utils/auth':{apiFetch:request},'./auth':{apiFetch:request},'../utils/workbookLimits':{MAX_WORKBOOK_BYTES:5000000,validateWorkbookBytes(){},validateWorkbookSheet(){},workbookReadOptions:{}},'../utils/screenBack':{useScreenBackHandler(){}},'../utils/reportLocationMap':{getInteractiveMapHtml:()=>''},'../utils/photoImport':{usablePhotoCoordinates:()=>true},'./PlaceSearchOverlay':{__esModule:true,default:'Search'},'./ReportLocationPicker':{__esModule:true,default:'Picker'}};
  const code=babel.transformSync(fs.readFileSync(file,'utf8'),{configFile:false,babelrc:false,plugins:[[require('../node_modules/@babel/plugin-transform-react-jsx'),{runtime:'automatic'}],require('../node_modules/@babel/plugin-transform-modules-commonjs')]}).code;
  new Function('require','exports',code)(name=>{if(name in deps)return deps[name];if(name.startsWith('.'))return load(path.resolve(path.dirname(file),name)+'.js');throw Error(name);},exp);return exp;
 }
 const Component=load(path.join(__dirname,'../components/BulkUploadModal.jsx')).default;
 function all(node){if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(all);return[node,...all(node.props?.children)];}
 const text=n=>typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join(''):n?.props?text(n.props.children):'';
 function flush(){let round=0;while(dirty||effects.length){assert.ok(round++<35);dirty=false;cursor=0;tree=Component({visible:true,userId:1,groupId:7,currentVisitCount:2,apiBaseUrl:'https://fixture.invalid'});effects.splice(0).forEach(fn=>fn());}}
 const find=predicate=>{flush();const n=all(tree).find(predicate);assert.ok(n,'control missing');return n;};
 async function press(label){const n=find(n=>n.props?.onPress&&(n.props.title===label||text(n)===label||n.props.accessibilityLabel===label));assert.ok(!n.props.disabled);await n.props.onPress();flush();}
 flush();return{press,find,posts,alerts,capacity,flush,async settle(){await new Promise(r=>setImmediate(r));flush();}};
}
(async()=>{
 const h=harness();await h.press('파일 선택');
 await h.press('12곳 등록');await h.alerts.at(-1)[2].find(x=>x.text==='등록').onPress();h.flush();
 assert.equal(h.posts.length,0,'all 12 rows exceed remaining capacity');
 await h.press('방문지 전체 선택');assert.ok(h.find(n=>n.props.title==='0곳 등록').props.disabled);
 for(const [row,name] of [[2,'현장 1'],[5,'현장 4'],[13,'현장 12']])await h.press(`${row}행 ${name} 선택`);
 assert.equal(h.find(n=>n.props.accessibilityLabel==='방문지 전체 선택').props.accessibilityState.checked,'mixed');
 await h.press('파일 항목 연결 변경');await h.press('첫째');await h.press('둘째');await h.press('둘째');await h.press('첫째');await h.press('설정 완료');
 assert.equal(h.find(n=>n.props.title==='3곳 등록').props.disabled,false,'sheet changes retain independent selections');
 await h.press('3곳 등록');await h.alerts.at(-1)[2].find(x=>x.text==='등록').onPress();await h.settle();
 assert.deepEqual(h.posts[0].locations.map(x=>x.rowNumber),[2,5,13]);assert.equal(h.capacity.length,1);
 assert.ok(h.find(n=>n.props.accessibilityLabel==='2행 현장 1 선택').props.disabled,'selection locked after sending');
 console.log('PASS: checkboxes select exact source rows, select-all/none, per-sheet persistence, capacity gating, submission lock');
})().catch(e=>{console.error(e);process.exitCode=1;});
