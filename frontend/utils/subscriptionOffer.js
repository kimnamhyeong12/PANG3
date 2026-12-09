// Fallback copy only. Purchase eligibility and price come from Play; access requires server verification.
export const subscriptionOffer = Object.freeze({
  productId: 'pinwork_premium', basePlanId: 'monthly', trialOfferId: 'trial-7d',
  trialDays: 7, monthlyPrice: 2900, currency: 'KRW', displayPrice: '2,900원',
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
