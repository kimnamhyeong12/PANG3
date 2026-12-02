export const guideSeenKey = userId => `pinwork:onboarding:v2:user:${userId}`;

export async function hasSeenGuide(storage, userId) {
  if (userId == null) return true;
  try { return await storage.getItem(guideSeenKey(userId)) === 'seen'; }
  catch { return false; }
}

export async function markGuideSeen(storage, userId) {
  if (userId == null) return;
  // Failure must never trap someone inside the introduction.
  try { await storage.setItem(guideSeenKey(userId), 'seen'); } catch {}
}
