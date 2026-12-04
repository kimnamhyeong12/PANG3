// Display configuration only. No local flag may activate a trial or grant paid access.
// Replace the display price with localized Play ProductDetails when billing is connected.
export const subscriptionOffer = Object.freeze({
  trialDays: 7, monthlyPrice: 2900, currency: 'KRW', displayPrice: '2,900원', billingReady: false,
});

export const subscriptionNoticeKey = userId => `pinwork:subscription-notice:v1:user:${userId}`;
export async function hasSeenSubscriptionNotice(storage, userId) {
  if (userId == null) return true;
  try { return await storage.getItem(subscriptionNoticeKey(userId)) === 'seen'; } catch { return false; }
}
export async function markSubscriptionNoticeSeen(storage, userId) {
  if (userId == null) return;
  try { await storage.setItem(subscriptionNoticeKey(userId), 'seen'); } catch {}
}
