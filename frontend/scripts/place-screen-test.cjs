// Render initial screen trees with native surfaces mocked. Device gestures are tested separately.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const babel = require('@babel/core');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const base = path.join(__dirname, '..');
const cache = new Map();
const nativeStyleSheet = require('./native-style-fixture.cjs');
const Surface = ({ children }) => React.createElement('div', null, children);
const InputSurface = ({ placeholder }) => React.createElement('input', { placeholder });
class Value { interpolate({outputRange}) { return outputRange[0]; } constructor(value) { this.value = value; } setValue(value) { this.value = value; } stopAnimation(callback) { callback?.(this.value); } }
const noOp = () => {};
let searchSafeAreaEdges;
const rn = { useWindowDimensions: () => ({width:400,height:800}), Animated: { Value, View: Surface, spring: () => ({ start: noOp }), timing: () => ({ start: noOp }) }, ActivityIndicator: Surface, BackHandler: { addEventListener: () => ({ remove: noOp }) }, FlatList: Surface, RefreshControl: Surface, Keyboard: { addListener: () => ({ remove: noOp }), dismiss: noOp }, KeyboardAvoidingView: Surface, Modal: ({ visible, children }) => visible ? React.createElement(Surface, null, children) : null, PanResponder: { create: () => ({ panHandlers: {} }) }, Platform: { OS: 'android' }, Pressable: Surface, ScrollView: Surface, Text: Surface, TextInput: Surface, TouchableOpacity: Surface, View: Surface, StyleSheet: { create: x => x, absoluteFill: {}, absoluteFillObject: {} } };
function load(file) {
  rn.StyleSheet = nativeStyleSheet;
  if (cache.has(file)) return cache.get(file);
  const exports = {}; cache.set(file, exports);
  const source = babel.transformSync(fs.readFileSync(file, 'utf8'), { configFile: false, babelrc: false, plugins: [[require.resolve('../node_modules/@babel/plugin-transform-react-jsx'), { runtime: 'automatic' }], require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')] }).code;
  const localRequire = name => {
    if (name === 'react') return React;
    if (name === 'react/jsx-runtime') return require(name);
    if (name === 'react-native') return rn;
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }), SafeAreaView: ({ edges, children }) => { searchSafeAreaEdges = edges; return React.createElement(Surface, null, children); } };
    if (name.endsWith('/localReports')) return { generateLocalReport: noOp, generateLocalReportHtml: noOp };
    if (name === 'expo-file-system') return { File: class {}, Directory: class {}, Paths: {document:{uri:'file://test'},cache:{uri:'file://cache'}} };
    if (name === 'expo-constants') return { executionEnvironment: 'bare' };
    if (name === 'react-native-svg') return { __esModule: true, default: Surface, Path: Surface, Polyline: Surface, Circle: Surface };
    if (name === '@expo/vector-icons') return { Ionicons: Surface };
    if (name.includes('async-storage')) return { getItem: async () => null, setItem: async () => {} };
    if (name.includes('kakao-navigation')) return { KakaoNavigationView: Surface, isWalkingMapAvailable: () => false, isKakaoNavigationAvailable: () => false, endRouteSession: noOp, wasRouteTaskRemoved: () => false };
    if (name.includes('notificationService')) return { stopRouteNotification: noOp, updateRouteNotification: noOp };
    if (name.includes('busanDistricts')) return { BUSAN_DISTRICT_CODES: {} };
    if (name.includes('PhotoUploadScreen') || name.includes('FacilityApplicationScreen')) return { __esModule: true, default: Surface };
    if (name.includes('BulkUploadModal')) return { __esModule: true, default: Surface };
    if (name.includes('CustomAlert')) return { showAlert: noOp };
    if (name.endsWith('/auth')) return { liveSync: { subscribe: () => noOp }, apiFetch: noOp, localImageForEditing: async uri => uri, protectedImageSource: async uri => ({ uri }) };
    if (name.includes('KakaoMapWebView') || name.includes('VoiceTextInput') || name.includes('WorkplaceField')) return { __esModule: true, default: Surface };
    if (name.endsWith('.json')) return JSON.parse(fs.readFileSync(path.resolve(path.dirname(file), name), 'utf8'));
    if (name.startsWith('.')) return load(path.resolve(path.dirname(file), name + '.js'));
    throw new Error('Unexpected dependency ' + name);
  };
  new Function('require', 'exports', 'module', source)(localRequire, exports, { exports });
  return exports;
}
const MapScreen = load(path.join(base, 'screens/MapScreen.js')).default;
rn.TextInput = InputSurface;
const html = renderToStaticMarkup(React.createElement(MapScreen, { user: { userId: 7, workSido: '부산광역시', workSigungu: '사상구' }, locations: [], routeSegments: [], groupAssignments: [] }));
assert.ok(!html.includes('안내 시작'), 'an empty workspace has no route start action'); assert.ok(!html.includes('근무지')); assert.ok(html.includes('미처리 업무'));
const { default: Search, HighlightedPlace } = load(path.join(base, 'components/PlaceSearchOverlay.js'));
let searchContainerStyle;
rn.KeyboardAvoidingView = ({ style, children }) => { searchContainerStyle = style; return React.createElement(Surface, null, children); };
const searchHtml = renderToStaticMarkup(React.createElement(Search, { userId: 7, onClose: noOp }));
assert.ok(searchHtml.includes('최근 검색'));
assert.ok(searchHtml.includes('placeholder="주소 또는 방문지 검색"'), 'search uses the ordinary text input');
assert.deepEqual(searchSafeAreaEdges, ['top'], 'search header respects the device status bar');
assert.equal(searchContainerStyle.position, 'absolute');
for (const edge of ['top', 'bottom', 'left', 'right']) assert.equal(searchContainerStyle[edge], 0, `Search must cover the map at ${edge}`);
const highlight = HighlightedPlace({ text: '동아대학교 부민캠퍼스', query: '동아대' });
const match = highlight.props.children.find(child => child.key === 'match0');
assert.equal(match.props.style.color, '#2477F3'); assert.equal(match.props.children, '동아대');
const Sheet = load(path.join(base, 'components/SearchResultSheet.js')).default;
let sheetGestures; let sheetPosition; let sheetScroll;
rn.PanResponder.create = config => { sheetGestures = config; return { panHandlers: {} }; };
rn.Animated.Value = class extends Value { constructor(value) { super(value); sheetPosition = this; } };
rn.Animated.spring = (value, options) => ({ start: callback => { value.setValue(options.toValue); callback?.({ finished: true }); } });
rn.ScrollView = props => { sheetScroll = props; return React.createElement(Surface, null, props.children); };
assert.ok(renderToStaticMarkup(React.createElement(Sheet, { height: 600, results: [], query: '동아대', locations: [] })).includes('검색 결과 0건'));
const gesture = (dy, vy = 0) => ({ dy, dx: 0, vy });
sheetGestures.onPanResponderGrant(null, gesture(6));
sheetGestures.onPanResponderMove(null, gesture(6));
assert.equal(sheetPosition.value, 200, 'taking the gesture must not jump by the capture threshold');
sheetGestures.onPanResponderMove(null, gesture(206));
assert.ok(sheetPosition.value > 200 && sheetPosition.value < 248, 'lower edge has bounded resistance');
sheetGestures.onPanResponderRelease(null, gesture(206));
assert.equal(sheetPosition.value, 200, 'over-pull settles back at the lower edge');
sheetGestures.onPanResponderGrant(null, gesture(-6));
sheetGestures.onPanResponderMove(null, gesture(-306));
sheetGestures.onPanResponderRelease(null, gesture(-306, -0.5));
assert.equal(sheetPosition.value, 0);
assert.equal(sheetGestures.onMoveShouldSetPanResponderCapture(null, gesture(-20)), true, 'first-row gestures belong to the entire sheet, including upward list handoff');
assert.equal(sheetGestures.onMoveShouldSetPanResponderCapture(null, { dy: 1, dx: 0 }), false, 'ordinary taps remain available for result selection');
sheetScroll.onScroll({ nativeEvent: { contentOffset: { y: 100 } } });
assert.equal(sheetGestures.onMoveShouldSetPanResponderCapture(null, gesture(20)), false, 'native list scroll must not be interrupted above its first row');
assert.equal(sheetGestures.onMoveShouldSetPanResponderCapture(null, gesture(-20)), false, 'native list retains upward scrolling away from its top');
sheetScroll.onScroll({ nativeEvent: { contentOffset: { y: 0 } } });
assert.equal(sheetGestures.onMoveShouldSetPanResponderCapture(null, gesture(20)), true, 'pulling down at the first row moves the sheet');
sheetGestures.onPanResponderGrant(null, gesture(6));
sheetGestures.onPanResponderMove(null, gesture(86));
assert.equal(sheetPosition.value, 80, 'downward pull from the first row moves the expanded sheet');
sheetGestures.onPanResponderRelease(null, gesture(86, 0.5));
assert.equal(sheetPosition.value, 200, 'downward pull settles in the half-height position');
rn.StatusBar = { currentHeight: 0 };
const ReportList = load(path.join(base, 'screens/ReportListScreen.js')).default;
let controls = [];
rn.TouchableOpacity = props => { controls.push(props); return React.createElement(Surface, null, props.children); };
const reportLocations = [
  { id: 1, status: 'pending', detailAddress: '작업 전 장소' },
  { id: 2, status: 'working', detailAddress: '작업 중 장소', workDate: '2026-10-15', roadAddress: '카드에서 숨길 주소', task: '카드에서 숨길 업무' },
  { id: 3, status: 'complete', detailAddress: '작업 후 장소' },
];
let selectedRows; let selectionChanges = 0;
const reportHtml = renderToStaticMarkup(React.createElement(ReportList, {
  locations: reportLocations, selectedIds: [1, 2, 3],
  onSelectionChange: () => selectionChanges++, onCreateReport: rows => { selectedRows = rows; },
}));
const checkboxes = controls.filter(control => control.accessibilityRole === 'checkbox');
assert.equal(checkboxes.length, 3);
assert.ok(checkboxes.every(control => control.disabled && !control.accessibilityState.checked),
  'status alone cannot enable downloads before the saved report has been verified');
checkboxes[0].onPress();
assert.equal(selectionChanges, 0, 'pre-work selection is guarded even if its handler is invoked');
for (const name of ['작업 전 장소','작업 중 장소','작업 후 장소']) assert.ok(reportHtml.includes(name));
assert.ok(!reportHtml.includes('카드에서 숨길 주소'));
assert.ok(!reportHtml.includes('카드에서 숨길 업무'));
// Verified saved-report selection and download behavior is covered in report-selection-test.cjs.
const GroupScreen = load(path.join(base, 'screens/GroupScreen.js')).default;
const groupProps = { user: { userId: 7 }, activeGroup: { groupId: 1, groupName: '현장 그룹' }, onBack: noOp };
const groupHtml = renderToStaticMarkup(React.createElement(GroupScreen, groupProps));
assert.ok(groupHtml.includes('그룹 관리') && groupHtml.includes('대시보드'));
assert.ok(!groupHtml.includes('팀 만들기') && !groupHtml.includes('초대 확인'), 'group actions no longer occupy list cards');
const overviewHtml = renderToStaticMarkup(React.createElement(GroupScreen, { ...groupProps, tab: 'dashboard', overview: React.createElement('div', null, '전체 대시보드 내용') }));
assert.ok(overviewHtml.includes('전체 대시보드 내용'));
assert.ok(!overviewHtml.includes('내 그룹'), 'overview replaces the list instead of nesting both scroll views');
console.log('Place screen render checks passed: map/search gestures and pre-work report selection guards');
