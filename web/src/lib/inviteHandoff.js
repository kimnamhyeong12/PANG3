export const INVITE_PACKAGE = 'com.pang3.fieldworkhelper';
export const validInviteToken = token => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

export function inviteHandoff(token, configuredStore) {
  if (!validInviteToken(token)) return null;
  const app = `pang3://join?token=${token}`;
  let store = null;
  try {
    const url = new URL(configuredStore);
    if (url.origin === 'https://play.google.com' && url.pathname === '/store/apps/details' && url.searchParams.get('id') === INVITE_PACKAGE) {
      const listing = new URL('https://play.google.com/store/apps/details');
      listing.searchParams.set('id', INVITE_PACKAGE);
      listing.searchParams.set('referrer', `pinwork_invite=${token}`);
      store = listing.href;
    }
  } catch { /* Pre-release: do not send users to a nonexistent listing. */ }
  const intent = `intent://join?token=${token}#Intent;scheme=pang3;package=${INVITE_PACKAGE};${store ? `S.browser_fallback_url=${encodeURIComponent(store)};` : ''}end`;
  return { app, store, intent };
}
