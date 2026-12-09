const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const config = require('../app.json').expo;
const { validateFirebasePackage } = require('../plugins/withFirebasePackage');
const root = path.resolve(__dirname, '../..');
const packageName = 'kr.co.pinwork.app';
assert.equal(config.android.package, packageName);
assert.equal(config.ios.bundleIdentifier, packageName);
assert.ok(config.plugins.includes('./plugins/withFirebasePackage'));
assert.doesNotThrow(() => validateFirebasePackage(config, path.join(root, 'frontend')));

(async () => {
  const { INVITE_PACKAGE, inviteHandoff } = await import('../../web/src/lib/inviteHandoff.js');
  assert.equal(INVITE_PACKAGE, packageName);
  const handoff = inviteHandoff('a'.repeat(43), `https://play.google.com/store/apps/details?id=${packageName}`);
  assert.ok(handoff.intent.includes(`package=${packageName};`));
  assert.equal(new URL(handoff.store).searchParams.get('id'), packageName);

  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'pinwork-identity-'));
  try {
    const writeFirebase = client => fs.writeFileSync(path.join(temporary, 'google-services.json'), JSON.stringify({ client }));
    assert.throws(() => validateFirebasePackage(config, temporary), /Firebase 설정 파일이 없습니다/);
    writeFirebase([{ client_info: { mobilesdk_app_id: 'fixture', android_client_info: { package_name: 'example.legacy.app' } } }]);
    assert.throws(() => validateFirebasePackage(config, temporary), /패키지명이 일치하지 않습니다/);
    writeFirebase([{ client_info: { mobilesdk_app_id: 'fixture', android_client_info: { package_name: packageName } } }]);
    assert.doesNotThrow(() => validateFirebasePackage(config, temporary));
    execFileSync('python', [path.join(root, 'tools/build_app_links.py'), '--output', temporary], {
      env: { ...process.env, ANDROID_APP_LINK_SHA256: Array(32).fill('AB').join(':'), IOS_APP_LINK_TEAM_ID: 'ABCDE12345' },
    });
    const android = JSON.parse(fs.readFileSync(path.join(temporary, 'assetlinks.json')));
    assert.equal(android[0].target.package_name, packageName);
    const ios = JSON.parse(fs.readFileSync(path.join(temporary, 'apple-app-site-association')));
    assert.equal(ios.applinks.details[0].appID, `ABCDE12345.${packageName}`);
  } finally {
    for (const file of ['google-services.json', 'assetlinks.json', 'apple-app-site-association']) {
      fs.rmSync(path.join(temporary, file), { force: true });
    }
    fs.rmdirSync(temporary);
  }
  console.log('PASS: app identity, invite/store handoff, association files and Firebase mismatch prevention');
})().catch(error => { console.error(error); process.exitCode = 1; });
