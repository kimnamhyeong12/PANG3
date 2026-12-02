const assert=require('node:assert/strict');
const {createScreen}=require('./map-recommendation-harness.cjs');
(async()=>{
 const app=createScreen({nativeWalking:true});
 app.props.locations=[{id:1,lat:35.1,lng:129.1,status:'pending',detailAddress:'합성 방문지'}];
 app.props.routeSegments=[{mode:'walk',destinationKey:'1',path:[{lat:35,lng:129},{lat:35.1,lng:129.1}],connectorPath:[],totalDistance:500,totalDuration:300}];
 app.props.isGuiding=true;app.render();
 let map=app.find('WalkingMap');assert.ok(map,'walking guidance mounts native map');
 map.props.onError({nativeEvent:{message:'카카오 지도의 앱 인증 설정을 확인해야 합니다. (401)',code:'401'}});app.render();
 assert.equal(app.find('WalkingMap'),undefined);assert.equal(app.props.isGuiding,true,'authentication failure keeps existing guidance running');
 assert.match(app.alerts.at(-1)[1],/401/);assert.ok(app.find('MapCanvas'));
 const before=app.requests.length;app.find('TouchableOpacity','도보 지도 다시 연결').props.onPress();app.render();
 map=app.find('WalkingMap');assert.ok(map,'explicit retry recreates native map');assert.equal(app.requests.length,before,'retry does not recalculate or request a new paid route');
 map.props.onReady({nativeEvent:{headingAvailable:true}});app.render();assert.equal(app.find('TouchableOpacity','도보 지도 다시 연결'),undefined);
 app.props.isGuiding=false;app.render();await app.settle();
 console.log('PASS: native authentication error is retained, fallback preserves guidance, explicit retry remounts map without route API calls');
})().catch(e=>{console.error(e);process.exitCode=1;});
