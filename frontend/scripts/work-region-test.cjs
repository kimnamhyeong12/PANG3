const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('../node_modules/@babel/core');
const root = path.join(__dirname, '..');
const source = babel.transformFileSync(path.join(root, 'utils/workRegion.js'), {
  configFile: false, babelrc: false,
  plugins: [require('../node_modules/@babel/plugin-transform-modules-commonjs')],
}).code;
const exportsObject = {};
new Function('exports', 'require', source)(exportsObject, name => require(path.resolve(root, 'utils', name)));
const { emptyWorkRegion, selectWorkRegion, childDistricts, serializeWorkRegion, parseWorkRegion, isWorkRegionComplete } = exportsObject;
const userRegion = { workSido: '부산광역시', workSigungu: '사하구' };
const groupRegion = { groupId: 9, regionSido: '인천광역시', regionSigungu: '검단구' };
const expectedGroupPath = '/api/sgis/boundaries/by-region?sido='+encodeURIComponent('인천광역시')+'&sigungu='+encodeURIComponent('검단구');
assert.equal(exportsObject.workspaceRegionBoundariesPath(userRegion, groupRegion), expectedGroupPath,
  'The main map must use its selected group region even when visits use the personal location scope');
for (const personal of [null, { personalWorkspace: true }, { personal: true }, { workspaceType: 'PERSONAL' }]) {
  assert.equal(exportsObject.workspaceRegionBoundariesPath(userRegion, personal), exportsObject.regionBoundariesPath({ sido:'부산광역시',sigungu:'사하구' }));
}
assert.equal(exportsObject.workspaceRegionBoundariesPath(userRegion,{ groupId:9 }),null,'A group without a region must not silently show the personal region');
const data = require('../constants/koreaRegions.json');
assert.equal(exportsObject.isOptionalWorkRegionValid(emptyWorkRegion()), true, 'an optional region may be omitted');
assert.equal(exportsObject.isOptionalWorkRegionValid({sido:'부산광역시',sigungu:'',gu:''}), false, 'a selected region must be complete');
assert.deepEqual(data, JSON.parse(fs.readFileSync(path.join(root, '../backend/src/main/resources/korea-regions.json'), 'utf8')), 'app/server must use the same hierarchy');
let value = emptyWorkRegion();
assert.equal(isWorkRegionComplete(value), false);
value = selectWorkRegion(value, 'sido', '충청남도');
value = selectWorkRegion(value, 'sigungu', '천안시');
assert.deepEqual(childDistricts(value), ['동남구', '서북구']);
assert.equal(isWorkRegionComplete(value), false, 'a city containing gu is incomplete until its gu is selected');
value = selectWorkRegion(value, 'gu', '동남구');
assert.equal(isWorkRegionComplete(value), true);
assert.equal(serializeWorkRegion(value), '천안시 동남구');
assert.deepEqual(parseWorkRegion('충청남도', '천안시 동남구'), value);
value = selectWorkRegion(value, 'sigungu', '아산시');
assert.equal(value.gu, ''); assert.equal(childDistricts(value).length, 0); assert.equal(isWorkRegionComplete(value), true);
value = selectWorkRegion(value, 'sido', '부산광역시');
assert.equal(value.sigungu, ''); assert.equal(value.gu, ''); assert.equal(isWorkRegionComplete(value), false);
value = selectWorkRegion(value, 'sigungu', '사하구');
assert.equal(childDistricts(value).length, 0); assert.equal(isWorkRegionComplete(value), true);
assert.equal(serializeWorkRegion(value), '사하구');
for (const sido of data.regions) for (const sigungu of data.districtsByRegion[sido]) {
  const region = { sido, sigungu, gu: '' };
  const children = childDistricts(region);
  if (children.length) {
    assert.equal(isWorkRegionComplete(region), false);
    for (const gu of children) {
      const full = { ...region, gu };
      assert.equal(isWorkRegionComplete(full), true);
      assert.deepEqual(parseWorkRegion(sido, serializeWorkRegion(full)), full);
    }
    assert.equal(isWorkRegionComplete({ ...region, gu: '다른 지역의 구' }), false);
  } else assert.equal(isWorkRegionComplete(region), true);
}
assert.equal(parseWorkRegion('전라북도', '전주시 완산구').sido, '전북특별자치도');
console.log('Conditional work-region selection passed: nationwide hierarchy, required gu, parent resets, storage round trips and shared server data');

(async () => {
  const h = require('./map-recommendation-harness.cjs').createScreen();
  h.props.activeGroup = { groupId:9, regionSido:'인천광역시',regionSigungu:'검단구' };
  h.render(); await h.settle();
  h.find('RegistrationFab').props.items.find(item => item.label === '공공시설물').onPress();
  h.render();
  const controls = () => h.nodes().find(node => node.props?.onRegionPress);
  controls().props.onRegionPress(); h.render();
  const first = h.requests.find(r => r.url.includes('/boundaries/by-region'));
  assert.equal(first.url, 'https://backend.test'+expectedGroupPath);
  h.response(first,{type:'FeatureCollection',features:[{properties:{adm_cd:'23130710',adm_nm:'인천광역시 검단구 검단동'},geometry:{type:'Polygon',coordinates:[[[126.6,37.6],[126.7,37.6],[126.7,37.7],[126.6,37.6]]]}}]});
  await h.settle();
  h.find('TouchableOpacity','검단동').props.onPress(); h.render();
  assert.equal(controls().props.regionLabel,'검단동');
  h.props.activeGroup = {...h.props.activeGroup,regionSido:'경기도',regionSigungu:'화성시 효행구'};
  h.render(); await h.settle();
  assert.equal(controls().props.regionLabel,'','Editing a region without changing group ID must clear the old selected boundary');
  assert.equal(h.find('MapCanvas').props.boundaries,null);
  controls().props.onRegionPress(); h.render();
  assert.ok(h.requests.some(r => decodeURIComponent(r.url).includes('sigungu=화성시 효행구')));
  console.log('Map workspace region passed: main personal-visit map follows group; same-group region edit clears old boundary');
})().catch(error => { console.error(error); process.exitCode=1; });
