const fs = require('fs');
const path = require('path');
const { withAppBuildGradle } = require('@expo/config-plugins');

function validateFirebasePackage(config, projectRoot) {
  const packageName = config.android?.package;
  const file = path.resolve(projectRoot, config.android?.googleServicesFile || './google-services.json');
  if (!fs.existsSync(file)) {
    throw new Error(`Firebase 설정 파일이 없습니다. Firebase에서 Android 앱 ${packageName}을 등록하고 google-services.json을 내려받아 frontend/google-services.json에 저장하세요.`);
  }
  const services = JSON.parse(fs.readFileSync(file, 'utf8'));
  const client = services.client?.find(item => item.client_info?.android_client_info?.package_name === packageName);
  if (!client?.client_info?.mobilesdk_app_id) {
    throw new Error(`Firebase에 등록된 Android 앱과 패키지명이 일치하지 않습니다. ${packageName}으로 새 Android 앱을 등록하고 내려받은 google-services.json으로 교체하세요. 기존 파일의 package_name만 수정하면 안 됩니다.`);
  }
}

module.exports = config => withAppBuildGradle(config, mod => {
  validateFirebasePackage(config, mod.modRequest.projectRoot);
  return mod;
});
module.exports.validateFirebasePackage = validateFirebasePackage;
