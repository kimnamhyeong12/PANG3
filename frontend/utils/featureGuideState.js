import AsyncStorage from '@react-native-async-storage/async-storage';

const seen = new Set();
export const featureGuideKey = (id, userId) => `pinwork:feature-guide:v1:${userId ?? 'device'}:${id}`;
export async function hasSeenFeatureGuide(key) {
  if (seen.has(key)) return true;
  try {
    if (await AsyncStorage.getItem(key) === 'seen') { seen.add(key); return true; }
  } catch {}
  return false;
}
export function completeFeatureGuide(key) {
  seen.add(key);
  return AsyncStorage.setItem(key, 'seen').catch(() => {});
}
