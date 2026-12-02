const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withAndroidStyles } = require('@expo/config-plugins');
const config = require('./app.json').expo;

// EAS can supply this as a build environment variable. Local prebuilds may use .env.
function nativeAppKey() {
  if (process.env.KAKAO_NATIVE_APP_KEY) return process.env.KAKAO_NATIVE_APP_KEY;
  if (process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY) return process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return '';
  const match = fs.readFileSync(envPath, 'utf8').match(/^KAKAO_NATIVE_APP_KEY\s*=\s*(.*)$/m);
  return match ? match[1].trim().replace(/^['"]|['"]$/g, '') : '';
}

function withKakaoNavigationKey(expoConfig) {
  return withAndroidManifest(expoConfig, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (!application) return mod;
    const metadata = application['meta-data'] || [];
    const name = 'com.pang3.KAKAO_NATIVE_APP_KEY';
    application['meta-data'] = metadata.filter((item) => item.$?.['android:name'] !== name);
    application['meta-data'].push({
      $: { 'android:name': name, 'android:value': nativeAppKey() },
    });
    return mod;
  });
}

function withAppWindowColors(expoConfig) {
  return withAndroidStyles(expoConfig, (mod) => {
    const theme = mod.modResults.resources.style?.find((style) => style.$?.name === 'AppTheme');
    if (!theme) return mod;
    const values = {
      'android:windowBackground': '#F4F8FF',
      'android:enforceNavigationBarContrast': 'false',
      'android:windowLightNavigationBar': 'true',
    };
    theme.item = (theme.item || []).filter((item) => !(item.$?.name in values));
    for (const [name, value] of Object.entries(values)) {
      theme.item.push({ $: { name }, _: value });
    }
    return mod;
  });
}


if (process.env.NODE_ENV === 'production' || ['production', 'release'].includes(process.env.EAS_BUILD_PROFILE)) {
  const value = process.env.EXPO_PUBLIC_API_BASE_URL || '';
  let url;
  try { url = new URL(value); } catch { throw new Error('출시 빌드는 HTTPS API 주소가 필요합니다.'); }
  if (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('출시 빌드는 HTTPS API 주소가 필요합니다.');
  }
}

module.exports = { ...config, plugins: [...config.plugins, withKakaoNavigationKey, withAppWindowColors] };
