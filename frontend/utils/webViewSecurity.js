// Static HTML uses a local HTTPS base. Remote pages must never gain the native bridge.
export function isLocalMapDocument(value) {
  if (value === 'about:blank') return true;
  try { const url = new URL(value); return url.origin === 'https://localhost' && url.pathname === '/' && !url.search; }
  catch { return false; }
}
export const mapWebViewSecurity = {
  mixedContentMode: 'never',
  allowFileAccess: false,
  allowFileAccessFromFileURLs: false,
  allowUniversalAccessFromFileURLs: false,
  javaScriptCanOpenWindowsAutomatically: false,
  setSupportMultipleWindows: false,
  sharedCookiesEnabled: false,
  thirdPartyCookiesEnabled: false,
  onShouldStartLoadWithRequest: request => {
    if (isLocalMapDocument(request.url)) return true;
    if (request.isTopFrame !== false) return false;
    try { const url = new URL(request.url); return url.protocol === 'https:' && /(^|\.)(kakao\.com|kakaocdn\.net|daumcdn\.net)$/.test(url.hostname); }
    catch { return false; }
  },
};
