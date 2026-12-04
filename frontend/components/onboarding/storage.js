export const welcomeSeenKey = 'pinwork:onboarding:v3:device';

export async function hasSeenWelcome(storage) {
  try {
    if (await storage.getItem(welcomeSeenKey) === 'seen' || await storage.getItem('pinwork:onboarding:v1') === 'seen') return true;
    const keys = typeof storage.getAllKeys === 'function' ? await storage.getAllKeys() : [];
    for (const key of keys.filter(key => key.startsWith('pinwork:onboarding:v2:user:'))) {
      if (await storage.getItem(key) === 'seen') return true;
    }
    return false;
  } catch { return false; }
}

export async function markWelcomeSeen(storage) {
  try { await storage.setItem(welcomeSeenKey, 'seen'); } catch {}
}
