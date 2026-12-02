const assert=require('node:assert/strict');
const {configureReleaseSigning}=require('../plugins/withReleaseSigning');
const original=`android {
 signingConfigs { debug { storeFile file('debug.keystore'); storePassword 'android' } }
 buildTypes {
  debug { signingConfig signingConfigs.debug }
  release { signingConfig signingConfigs.debug; minifyEnabled true }
 }
}`;
const actual=configureReleaseSigning(original);
assert.match(actual,/buildTypes\s*\{\s*debug\s*\{ signingConfig signingConfigs.debug/);
assert.match(actual,/buildTypes[\s\S]*?release\s*\{ signingConfig signingConfigs.release/);
assert.match(actual,/\.\.\/signing\/upload.properties/);
assert.match(actual,/throw new GradleException/);
assert.equal(configureReleaseSigning(actual),actual);
assert.throws(()=>configureReleaseSigning('android { signingConfigs {} buildTypes {} }'),/Cannot configure/);
console.log('Release signing checks: debug stays debug, release requires private identity, prebuild persistence and fail-closed generation');
