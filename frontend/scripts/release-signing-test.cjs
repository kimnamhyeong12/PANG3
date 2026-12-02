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
const fs=require('node:fs'),path=require('node:path');
const ignored=require('ignore')().add(fs.readFileSync(path.resolve(__dirname,'../../.easignore'),'utf8'));
for(const file of ['frontend/signing/upload.properties','frontend/signing/pinwork-upload.jks','frontend/android/signing/pinwork-upload.jks','frontend/credentials.json'])assert.equal(ignored.ignores(file),true,file);
for(const file of ['frontend/app.json','frontend/plugins/withReleaseSigning.js','frontend/utils/webViewSecurity.js'])assert.equal(ignored.ignores(file),false,file);
console.log('Release signing checks: debug stays debug, release requires private identity, prebuild persistence and fail-closed generation');
