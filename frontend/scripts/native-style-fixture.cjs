// Evaluate the StyleSheet export installed with this app instead of inventing
// compatibility properties in a mock (RN 0.86 removed absoluteFillObject).
const babel = require('../node_modules/@babel/core');
const file = require.resolve('../node_modules/react-native/Libraries/StyleSheet/StyleSheetExports.js');
const code = babel.transformFileSync(file, { configFile:false, babelrc:false, plugins:[
  require.resolve('../node_modules/@babel/plugin-transform-flow-strip-types'),
  require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs'),
] }).code;
const moduleScope = { exports:{} };
new Function('require','module','exports','__DEV__',code)(name => {
  if (name.endsWith('composeStyles')) return (a,b) => [a,b];
  if (name.endsWith('ReactNativeStyleAttributes')) return {};
  if (name.endsWith('flattenStyle')) return value => value;
  if (name.endsWith('PixelRatio')) return { default:{ get:() => 2, roundToNearestPixel:value => Math.round(value * 2) / 2 } };
  throw new Error(`Unexpected StyleSheet dependency: ${name}`);
},moduleScope,moduleScope.exports,false);
module.exports = moduleScope.exports.default;
